import { Hono } from 'hono';
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../db';
import { matches, games, stages, tournaments } from '../db/schema';
import { AppError } from '../middleware/error';
import { authMiddleware } from '../middleware/auth';
import { canManageTournament } from '../services/perm';
import { updateStandings } from '../services/standings';

/** 事务内可用的数据库句柄（与 Db 同构，仅缺运行时 $client 元数据） */
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** 检查赛事是否全部比赛结束，若是则将赛事状态更新为 completed */
async function checkTournamentComplete(db: Tx, tournamentId: string) {
  const [tournament] = await db.select({ status: tournaments.status }).from(tournaments).where(eq(tournaments.id, tournamentId)).limit(1);
  // M1：仅进行中的赛事可自动完成（cancelled/completed 不被覆盖）
  if (!tournament || tournament.status !== 'ongoing') return;
  const tournamentStages = await db.select({ id: stages.id }).from(stages).where(eq(stages.tournamentId, tournamentId));
  if (tournamentStages.length === 0) return;
  const stageIds = tournamentStages.map((s) => s.id);
  const allMatches = await db.select({ status: matches.status }).from(matches).where(inArray(matches.stageId, stageIds));
  const hasIncomplete = allMatches.some((m) => m.status === 'pending' || m.status === 'in_progress');
  if (!hasIncomplete && allMatches.length > 0) {
    await db.update(tournaments).set({ status: 'completed' }).where(eq(tournaments.id, tournamentId));
  }
}

/** 推进胜者（及双败败者）到下游比赛的空槽位，避免重复占位 */
async function advanceMatchTeams(
  tx: Tx,
  locked: typeof matches.$inferSelect,
  winnerId: string | null,
  loserId: string | null,
) {
  if (locked.nextMatchId && winnerId) {
    const [nextMatch] = await tx.select().from(matches).where(eq(matches.id, locked.nextMatchId)).limit(1);
    if (nextMatch && nextMatch.team1Id !== winnerId && nextMatch.team2Id !== winnerId) {
      if (!nextMatch.team1Id) {
        await tx.update(matches).set({ team1Id: winnerId }).where(eq(matches.id, nextMatch.id));
      } else if (!nextMatch.team2Id) {
        await tx.update(matches).set({ team2Id: winnerId }).where(eq(matches.id, nextMatch.id));
      }
    }
  }

  if (locked.nextLosersMatchId && loserId) {
    const [losersMatch] = await tx.select().from(matches).where(eq(matches.id, locked.nextLosersMatchId)).limit(1);
    if (losersMatch && losersMatch.team1Id !== loserId && losersMatch.team2Id !== loserId) {
      if (!losersMatch.team1Id) {
        await tx.update(matches).set({ team1Id: loserId }).where(eq(matches.id, losersMatch.id));
      } else if (!losersMatch.team2Id) {
        await tx.update(matches).set({ team2Id: loserId }).where(eq(matches.id, losersMatch.id));
      }
    }
  }
}

export const matchRoutes = new Hono<{ Variables: { user: any | null; db: Db } }>();
matchRoutes.use('*', authMiddleware);

// ========== 公开路由 ==========
matchRoutes.get('/:id', async (c) => {
  const id = c.req.param('id');
  const [match] = await c.get('db').select().from(matches).where(eq(matches.id, id)).limit(1);
  if (!match) throw new AppError('NOT_FOUND', '比赛不存在', 404);

  const matchGames = await c.get('db').select().from(games).where(eq(games.matchId, id));
  return c.json({ ...match, games: matchGames });
});

// ========== 管理路由（赛事管理者或系统管理员） ==========
// 校验当前用户对该比赛所属赛事有管理权
matchRoutes.use('/:id/*', async (c, next) => {
  const id = c.req.param('id');
  const db = c.get('db');
  const [match] = await db.select().from(matches).where(eq(matches.id, id)).limit(1);
  if (!match) throw new AppError('NOT_FOUND', '比赛不存在', 404);
  const [stage] = await db.select().from(stages).where(eq(stages.id, match.stageId)).limit(1);
  const [tournament] = stage
    ? await db.select().from(tournaments).where(eq(tournaments.id, stage.tournamentId)).limit(1)
    : [];
  if (!canManageTournament(c.get('user'), tournament)) throw new AppError('FORBIDDEN', '无权管理该赛事', 403);
  await next();
});

matchRoutes.put('/:id/score', async (c) => {
  const id = c.req.param('id');
  const [match] = await c.get('db').select().from(matches).where(eq(matches.id, id)).limit(1);
  if (!match) throw new AppError('NOT_FOUND', '比赛不存在', 404);
  if (match.status === 'completed') throw new AppError('MATCH_COMPLETED', '比赛已结束');

  const [stage] = await c.get('db').select().from(stages).where(eq(stages.id, match.stageId)).limit(1);
  if (!stage) throw new AppError('NOT_FOUND', '阶段不存在', 404);

  const [tournament] = await c.get('db').select().from(tournaments).where(eq(tournaments.id, stage.tournamentId)).limit(1);
  if (!tournament) throw new AppError('NOT_FOUND', '赛事不存在', 404);
  // M1：已取消/已结束的赛事不允许录入比分
  if (tournament.status === 'cancelled' || tournament.status === 'completed') {
    throw new AppError('TOURNAMENT_CLOSED', '赛事已关闭，无法录入比分', 400);
  }

  const data = await c.req.json() as { games: { game_number: number; winner_id: string | null; map?: string; duration?: number }[] };

  const matchDecided = await c.get('db').transaction(async (tx) => {
    // 锁定比赛行，串行化同场比赛的并发比分提交，避免出现复读提交/插入乱序
    const [locked] = await tx.select().from(matches).where(eq(matches.id, id)).for('update').limit(1);
    if (!locked) throw new AppError('NOT_FOUND', '比赛不存在', 404);
    // 并发下重复提交：前一个事务已把比赛标记为 completed → 本事务拒绝再改（与入口校验一致）
    if (locked.status === 'completed') throw new AppError('MATCH_COMPLETED', '比赛已结束');

    // 场次集合兜底（缺游戏详情时初始化）：比赛不存在任何游戏记录时，
    // 将提交的游戏当作首个快照（保留后续对既有游戏的更新语义）。
    const existingGames = await tx.select().from(games).where(eq(games.matchId, id)).orderBy(games.gameNumber);
    const existingByNumber = new Map(existingGames.map((g) => [g.gameNumber, g]));

    // Upsert：已存在的游戏按 game_number 更新（不清除其余的既有比赛），不存在则插入。
    // 只更新提交里出现的游戏；未在 payload 中的既有游戏（如 BO5 中先录了 1-3 局、再补录 4 局）原样保留。
    for (const g of data.games) {
      const current = existingByNumber.get(g.game_number);
      if (current) {
        await tx.update(games).set({
          winnerId: g.winner_id ?? null,
          map: g.map,
          duration: g.duration,
        }).where(eq(games.id, current.id));
      } else {
        await tx.insert(games).values({
          matchId: id,
          gameNumber: g.game_number,
          winnerId: g.winner_id ?? null,
          map: g.map,
          duration: g.duration,
        });
      }
    }

    const allGames = await tx.select().from(games).where(eq(games.matchId, id));
    const team1Wins = allGames.filter((g) => g.winnerId === locked.team1Id).length;
    const team2Wins = allGames.filter((g) => g.winnerId === locked.team2Id).length;
    const winsNeeded = Math.ceil(tournament.boCount / 2);

    const updates: Partial<typeof matches.$inferInsert> = { team1Score: team1Wins, team2Score: team2Wins };

    if (team1Wins >= winsNeeded || team2Wins >= winsNeeded) {
      const winnerId = team1Wins >= winsNeeded ? locked.team1Id : locked.team2Id;
      const loserId = winnerId === locked.team1Id ? locked.team2Id : locked.team1Id;
      updates.winnerId = winnerId;
      updates.loserId = loserId;
      updates.status = 'completed';

      await advanceMatchTeams(tx, locked, winnerId, loserId);

      // 更新积分榜（M5：仅循环赛/瑞士轮有积分榜，避免单败/双败数据污染）
      if (tournament.format === 'round_robin' || tournament.format === 'swiss') {
        // updateStandings 只接受普通 Db（缺 $client 元数据的事务类型不相容）；此处传给它的仅是 select/update/insert 查询，运行时无差别
        await updateStandings(tx as unknown as Db, tournament.id, locked.stageId);
      }
    } else if (data.games.length > 0) {
      // 已录入比分但未决出胜负 → 比赛进行中
      updates.status = 'in_progress';
    }

    await tx.update(matches).set(updates).where(eq(matches.id, id));

    // 比赛决出后，检查整个赛事是否结束
    if (updates.status === 'completed') {
      await checkTournamentComplete(tx, tournament.id);
    }

    return updates.status === 'completed';
  });
  return c.json({ message: '比分已更新', match_decided: matchDecided });
});

matchRoutes.put('/:id/schedule', async (c) => {
  const id = c.req.param('id');
  const data = await c.req.json() as { scheduled_at: string };
  await c.get('db').update(matches).set({ scheduledAt: new Date(data.scheduled_at) }).where(eq(matches.id, id));
  return c.json({ message: '比赛时间已设置' });
});

// 一键判负 / 弃权（W/O）：指定胜方，自动按 BO 所需胜场计分并推进下游
matchRoutes.post('/:id/forfeit', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({})) as { winner_id?: string };
  const winnerId = body.winner_id;

  await c.get('db').transaction(async (tx) => {
    const [locked] = await tx.select().from(matches).where(eq(matches.id, id)).for('update').limit(1);
    if (!locked) throw new AppError('NOT_FOUND', '比赛不存在', 404);
    if (locked.status === 'completed' || locked.status === 'walkthrough') {
      throw new AppError('MATCH_COMPLETED', '比赛已结束，如需调整请先撤销', 400);
    }

    const [stage] = await tx.select().from(stages).where(eq(stages.id, locked.stageId)).limit(1);
    if (!stage) throw new AppError('NOT_FOUND', '阶段不存在', 404);
    const [tournament] = await tx.select().from(tournaments).where(eq(tournaments.id, stage.tournamentId)).limit(1);
    if (!tournament) throw new AppError('NOT_FOUND', '赛事不存在', 404);
    if (tournament.status === 'cancelled' || tournament.status === 'completed') {
      throw new AppError('TOURNAMENT_CLOSED', '赛事已关闭，无法判负', 400);
    }

    if (!locked.team1Id || !locked.team2Id) {
      throw new AppError('INVALID_WINNER', '对阵双方未就绪，无法判负', 400);
    }
    if (!winnerId || (winnerId !== locked.team1Id && winnerId !== locked.team2Id)) {
      throw new AppError('INVALID_WINNER', '胜方必须是本场比赛的参赛队伍之一', 400);
    }

    const loserId = winnerId === locked.team1Id ? locked.team2Id : locked.team1Id;
    const winsNeeded = Math.ceil(tournament.boCount / 2);

    await tx.update(matches).set({
      team1Score: winnerId === locked.team1Id ? winsNeeded : 0,
      team2Score: winnerId === locked.team2Id ? winsNeeded : 0,
      winnerId,
      loserId,
      status: 'walkthrough',
    }).where(eq(matches.id, id));

    await advanceMatchTeams(tx, locked, winnerId, loserId);

    if (tournament.format === 'round_robin' || tournament.format === 'swiss') {
      await updateStandings(tx as unknown as Db, tournament.id, locked.stageId);
    }

    await checkTournamentComplete(tx, tournament.id);
  });

  return c.json({ message: '已判负并晋级胜方', winner_id: winnerId });
});

// 撤销 / 重置比分：清零本场赛果并安全回退尚未开打的下游晋级槽位
matchRoutes.post('/:id/reset', async (c) => {
  const id = c.req.param('id');

  await c.get('db').transaction(async (tx) => {
    const [locked] = await tx.select().from(matches).where(eq(matches.id, id)).for('update').limit(1);
    if (!locked) throw new AppError('NOT_FOUND', '比赛不存在', 404);
    if (locked.status === 'pending' && locked.team1Score === 0 && locked.team2Score === 0 && !locked.winnerId) {
      throw new AppError('NOTHING_TO_RESET', '本场比赛尚未录入比分，无需撤销', 400);
    }

    const [stage] = await tx.select().from(stages).where(eq(stages.id, locked.stageId)).limit(1);
    if (!stage) throw new AppError('NOT_FOUND', '阶段不存在', 404);
    const [tournament] = await tx.select().from(tournaments).where(eq(tournaments.id, stage.tournamentId)).limit(1);
    if (!tournament) throw new AppError('NOT_FOUND', '赛事不存在', 404);
    if (tournament.status === 'cancelled') {
      throw new AppError('TOURNAMENT_CLOSED', '赛事已取消，无法撤销比分', 400);
    }

    // 下游安全校验：若下一轮或败者组下游已开打/结束，先拒绝回滚避免破坏赛程
    if (locked.nextMatchId && locked.winnerId) {
      const [nextMatch] = await tx.select().from(matches).where(eq(matches.id, locked.nextMatchId)).for('update').limit(1);
      if (nextMatch) {
        if (nextMatch.status !== 'pending') {
          throw new AppError('DOWNSTREAM_DECIDED', '下一轮比赛已开打或已结束，请先撤销下一轮比赛', 409);
        }
        const patch: Partial<typeof matches.$inferInsert> = {};
        if (nextMatch.team1Id === locked.winnerId) patch.team1Id = null;
        if (nextMatch.team2Id === locked.winnerId) patch.team2Id = null;
        if (Object.keys(patch).length > 0) {
          await tx.update(matches).set(patch).where(eq(matches.id, nextMatch.id));
        }
      }
    }

    if (locked.nextLosersMatchId && locked.loserId) {
      const [losersMatch] = await tx.select().from(matches).where(eq(matches.id, locked.nextLosersMatchId)).for('update').limit(1);
      if (losersMatch) {
        if (losersMatch.status !== 'pending') {
          throw new AppError('DOWNSTREAM_DECIDED', '败者组下游比赛已开打或已结束，请先撤销下游比赛', 409);
        }
        const patch: Partial<typeof matches.$inferInsert> = {};
        if (losersMatch.team1Id === locked.loserId) patch.team1Id = null;
        if (losersMatch.team2Id === locked.loserId) patch.team2Id = null;
        if (Object.keys(patch).length > 0) {
          await tx.update(matches).set(patch).where(eq(matches.id, losersMatch.id));
        }
      }
    }

    await tx.delete(games).where(eq(games.matchId, id));
    await tx.update(matches).set({
      status: 'pending',
      team1Score: 0,
      team2Score: 0,
      winnerId: null,
      loserId: null,
    }).where(eq(matches.id, id));

    if (tournament.status === 'completed') {
      await tx.update(tournaments).set({ status: 'ongoing' }).where(eq(tournaments.id, tournament.id));
    }

    if (tournament.format === 'round_robin' || tournament.format === 'swiss') {
      await updateStandings(tx as unknown as Db, tournament.id, locked.stageId);
    }
  });

  return c.json({ message: '比分已撤销，可重新录入' });
});
