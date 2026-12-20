import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import type { Db } from '../db';
import { users, teams, teamPlayers, tournamentTeams, registrations, payments, tournaments, stages } from '../db/schema';
import { AppError } from '../middleware/error';
import { authMiddleware, requireAuth, type AuthUser } from '../middleware/auth';
import { refundRegistrationPayment } from '../services/refund';

/**
 * 身份路由（Neon Managed Better Auth 接管后）：
 * - 注册/登录/登出/改密/会话管理由 Neon Auth 服务处理（Web 端经 @neon/auth 客户端调用），
 *   本路由不再校验密码、不再签发 cookie。
 * - 这里保留与本地 users 表相关的接口：当前映射用户 /me、通知偏好、注销账号。
 */
const auth = new Hono<{ Variables: { user: AuthUser | null; db: Db } }>();

auth.use('*', authMiddleware, requireAuth);

// 当前映射用户（供验证与个人页）
auth.get('/me', async (c) => {
  const user = c.get('user')!;
  const [dbUser] = await c.get('db').select({
    id: users.id,
    username: users.username,
    role: users.role,
    avatarUrl: users.avatarUrl,
    displayName: users.displayName,
    bio: users.bio,
  }).from(users).where(eq(users.id, user.id)).limit(1);
  if (!dbUser) {
    throw new AppError('NOT_FOUND', '用户不存在', 404);
  }
  return c.json(dbUser);
});

const selfRoleSchema = z.object({
  role: z.enum(['user', 'team_manager', 'tournament_manager']),
  display_name: z.string().trim().min(1).max(50).optional(),
});

// 注册后自助选择身份（仅允许 user / team_manager / tournament_manager，严禁提权为 admin，且不降级已有 admin）
auth.post('/role', zValidator('json', selfRoleSchema), async (c) => {
  const user = c.get('user')!;
  const body = c.req.valid('json');
  const patch: { role?: 'user' | 'team_manager' | 'tournament_manager'; displayName?: string } = {};
  if (user.role !== 'admin') {
    patch.role = body.role;
  }
  if (body.display_name) {
    patch.displayName = body.display_name;
  }
  if (Object.keys(patch).length > 0) {
    await c.get('db').update(users).set(patch).where(eq(users.id, user.id));
  }
  const [updated] = await c.get('db').select({
    id: users.id,
    username: users.username,
    role: users.role,
    displayName: users.displayName,
  }).from(users).where(eq(users.id, user.id)).limit(1);
  if (!updated) {
    throw new AppError('NOT_FOUND', '用户不存在', 404);
  }
  return c.json(updated);
});

// 更新个人资料（登录用户）
auth.put('/me', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json() as {
    avatar_url?: string;
    display_name?: string;
    bio?: string;
  };
  await c.get('db').update(users).set({
    avatarUrl: body.avatar_url ?? null,
    displayName: body.display_name ?? null,
    bio: body.bio ?? null,
  }).where(eq(users.id, user.id));
  return c.json({ message: '个人资料已更新' });
});

// ===== 通知偏好 =====

// 获取通知偏好
auth.get('/preferences', async (c) => {
  const user = c.get('user')!;
  const [dbUser] = await c.get('db').select({ preferences: users.preferences }).from(users).where(eq(users.id, user.id)).limit(1);
  return c.json(dbUser?.preferences ?? {});
});

// 更新通知偏好
auth.put('/preferences', async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json() as Record<string, unknown>;
  await c.get('db').update(users).set({ preferences: body }).where(eq(users.id, user.id));
  return c.json({ message: '偏好已保存' });
});

// ===== 注销账号 =====

auth.delete('/account', async (c) => {
  const user = c.get('user')!;
  const db = c.get('db');

  // H1：清理所有引用该用户的外键记录（no action 的 5 张表），避免删除 500
  const uid = user.id;

  // 1. 用户拥有的全局队伍（含选手、赛事关联）
  const ownedTeams = await db.select().from(teams).where(eq(teams.ownerId, uid));
  for (const t of ownedTeams) {
    await db.delete(teamPlayers).where(eq(teamPlayers.teamId, t.id));
    await db.delete(tournamentTeams).where(eq(tournamentTeams.teamId, t.id));
    await db.delete(teams).where(eq(teams.id, t.id));
  }

  // 2. 用户创建的赛事（含其报名/支付/赛程/比赛）
  const hosted = await db.select().from(tournaments).where(eq(tournaments.createdBy, uid));
  for (const t of hosted) {
    const regs = await db.select().from(registrations).where(eq(registrations.tournamentId, t.id));
    for (const r of regs) {
      const refund = await refundRegistrationPayment(db, r.id, { notifyUser: false });
      if (!refund.ok && refund.status === 'pending_refund') {
        // 真实网关订单退款未执行：注销仍继续，但必须留痕转人工处理，不得假报已退款
        console.warn(`[auth] 注销：报名 ${r.id} 的支付退款未执行（${refund.error}），需人工在网关侧退款`);
      }
      await db.delete(registrations).where(eq(registrations.id, r.id));
    }
    await db.delete(payments).where(eq(payments.tournamentId, t.id));
    await db.delete(tournamentTeams).where(eq(tournamentTeams.tournamentId, t.id));
    await db.delete(stages).where(eq(stages.tournamentId, t.id));
    await db.delete(tournaments).where(eq(tournaments.id, t.id));
  }

  // 3. 用户报名的记录（含支付退款）
  const myRegs = await db.select().from(registrations).where(eq(registrations.userId, uid));
  for (const r of myRegs) {
    const refund = await refundRegistrationPayment(db, r.id, { notifyUser: false });
    if (!refund.ok && refund.status === 'pending_refund') {
      console.warn(`[auth] 注销：报名 ${r.id} 的支付退款未执行（${refund.error}），需人工在网关侧退款`);
    }
    await db.delete(registrations).where(eq(registrations.id, r.id));
  }

  // 4. 孤儿支付单（理论上已被 2/3 覆盖，防御性清理）
  await db.delete(payments).where(eq(payments.userId, uid));

  // 5. 删除用户（notifications/predictions/sessions 为 cascade，自动清理）
  await db.delete(users).where(eq(users.id, uid));
  return c.json({ message: '账号已注销' });
});

export const authRoutes = auth;