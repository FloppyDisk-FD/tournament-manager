<script lang="ts">
	import { untrack } from 'svelte';
	import { api } from '$lib/api/client';
	import { ArrowRight, ClipboardList, Copy, Flag, Radio, RotateCcw } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import BackLink from '$lib/components/BackLink.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import Input from '$lib/components/Input.svelte';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import { success, error } from '$lib/stores/toast.svelte';

	let { data } = $props();
	let matches = $state(untrack(() => data.matches ?? []));
	let editingMatch = $state<string | null>(null);
	let gameScores = $state<Record<number, { home: number; away: number }>>({});
	/** 编辑中的比赛时间输入（datetime-local 字符串） */
	let matchTimeInput = $state('');
	let generating = $state(false);
	let justCompleted = $state<string | null>(null);
	let submitting = $state<string | null>(null);
	let statusFilter = $state<'all' | 'pending' | 'completed'>('all');

	const pendingCount = $derived(matches.filter((m: any) => m.status !== 'completed' && m.status !== 'walkthrough').length);
	const completedCount = $derived(matches.filter((m: any) => m.status === 'completed' || m.status === 'walkthrough').length);
	const filteredMatches = $derived(
		statusFilter === 'all'
			? matches
			: statusFilter === 'completed'
				? matches.filter((m: any) => m.status === 'completed' || m.status === 'walkthrough')
				: matches.filter((m: any) => m.status !== 'completed' && m.status !== 'walkthrough')
	);

	const draftScoreSummary = $derived.by(() => {
		let home = 0;
		let away = 0;
		for (const s of Object.values(gameScores)) {
			if (s.home > s.away) home++;
			else if (s.away > s.home) away++;
		}
		return { home, away };
	});

	async function copyMatchOverlay(matchId: string) {
		const url = `${window.location.origin}/overlay/tournaments/${data.tournament.id}/scoreboard?matchId=${matchId}`;
		try {
			await navigator.clipboard.writeText(url);
			success('已复制本场 OBS 比分条链接');
		} catch {
			error('复制失败，请手动复制');
		}
	}

	let grouped = $derived(() => {
		// 按 stage 分组，每个 stage 内再按 round 分组
		const stageMap = new Map<string, { stageName: string; stageOrder: number; rounds: Map<number, any[]> }>();
		for (const m of filteredMatches) {
			const stageKey = m.stageId ?? 'main';
			if (!stageMap.has(stageKey)) {
				stageMap.set(stageKey, {
					stageName: m.stageName ?? '主赛程',
					stageOrder: m.stageOrder ?? 0,
					rounds: new Map(),
				});
			}
			const stage = stageMap.get(stageKey)!;
			if (!stage.rounds.has(m.round)) stage.rounds.set(m.round, []);
			stage.rounds.get(m.round)!.push(m);
		}
		// 展平为 stage-round 列表，按 stageOrder + round 排序
		const result: { stageName: string; stageOrder: number; round: number; matches: any[] }[] = [];
		for (const stage of stageMap.values()) {
			for (const [round, ms] of stage.rounds) {
				result.push({
					stageName: stage.stageName,
					stageOrder: stage.stageOrder,
					round,
					matches: ms.sort((a, b) => (a.position ?? 0) - (b.position ?? 0)),
				});
			}
		}
		return result.sort((a, b) => {
			if (a.stageOrder !== b.stageOrder) return a.stageOrder - b.stageOrder;
			return a.round - b.round;
		});
	});

	let canGenerateNextRound = $derived(
		data.tournament.format === 'swiss' &&
		matches.length > 0 &&
		matches.every(m => m.status === 'completed')
	);

	// 判断哪一方是胜者（基于比分或判负记录）
	function winnerSide(match: any): 0 | 1 | 2 | null {
		if (match.status !== 'completed' && match.status !== 'walkthrough') return null;
		const wid = match.winnerId ?? match.winner_id;
		const t1 = teamId(match, 1);
		const t2 = teamId(match, 2);
		if (wid && wid === t1) return 1;
		if (wid && wid === t2) return 2;
		const s1 = match.team1Score ?? match.team1_score ?? 0;
		const s2 = match.team2Score ?? match.team2_score ?? 0;
		if (s1 > s2) return 1;
		if (s2 > s1) return 2;
		return null;
	}

	async function forfeitMatch(match: any, winnerId: string, winnerName: string) {
		if (!confirm(`确定判「${winnerName}」直接获胜（对方弃权/判负）？`)) return;
		submitting = match.id;
		try {
			await api.post(`/matches/${match.id}/forfeit`, { winner_id: winnerId });
			matches = await api.get<any[]>(`/tournaments/${data.tournament.id}/matches`).then(r => Array.isArray(r) ? r : []);
			editingMatch = null;
			justCompleted = match.id;
			success('已判负并更新赛程');
			setTimeout(() => { justCompleted = null; }, 800);
		} catch (e: any) {
			error(e?.message || '判负操作失败');
		} finally {
			submitting = null;
		}
	}

	async function resetMatch(match: any) {
		if (!confirm('确定撤销本场比分？下游尚未开打的晋级槽位也将同步退回。')) return;
		submitting = match.id;
		try {
			await api.post(`/matches/${match.id}/reset`);
			matches = await api.get<any[]>(`/tournaments/${data.tournament.id}/matches`).then(r => Array.isArray(r) ? r : []);
			editingMatch = null;
			success('比分已撤销，可重新录入');
		} catch (e: any) {
			error(e?.message || '撤销失败');
		} finally {
			submitting = null;
		}
	}

	/** 兼容扁平字段与嵌套对象（API 返回 team1_id / team1.name） */
	function teamId(match: any, n: 1 | 2): string | null {
		return (n === 1 ? match.team1Id ?? match.team1_id ?? match.team1?.id : match.team2Id ?? match.team2_id ?? match.team2?.id) ?? null;
	}

	async function startEdit(match: any) {
		editingMatch = match.id;
		const bo = Number(data.tournament.boCount) || 1;

		// 预填已录入比分：优先读取该场比赛的游戏明细（GET /matches/:id），
		// 让平局/已定胜负的局次在再次编辑时原样保留，避免把既有 winner 重置为空。
		const byNumber = new Map<number, any>();
		try {
			const detail = await api.get<any>(`/matches/${match.id}`);
			const gs = Array.isArray(detail?.games) ? detail.games : [];
			for (const g of gs) {
				// GET /matches/:id 返回 drizzle 行（camelCase: gameNumber/winnerId），
				// 部分兼容层端点返回 snake_case；两种都兜底读取。
				const num = g?.gameNumber ?? g?.game_number;
				if (typeof num === 'number') byNumber.set(num, g);
			}
		} catch {
			// 明细读取失败时回退为空（按局数初始化，不阻塞编辑）。
		}

		gameScores = {};
		for (let i = 0; i < bo; i++) {
			const g = byNumber.get(i + 1);
			const t1 = teamId(match, 1);
			const t2 = teamId(match, 2);
			const wid = g?.winnerId ?? g?.winner_id;
			gameScores[i] = {
				home: wid === t1 ? 1 : 0,
				away: wid === t2 ? 1 : 0,
			};
		}
		// 预填比赛时间（datetime-local 格式，本地时区）
		if (match.scheduled_at) {
			const d = new Date(match.scheduled_at);
			matchTimeInput = formatDateTimeLocal(d);
		} else {
			matchTimeInput = '';
		}
	}

	/** Date → datetime-local 字符串（本地时区） */
	function formatDateTimeLocal(d: Date): string {
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
	}

	/** 时间显示格式化 */
	function fmtTime(iso: string | null | undefined): string {
		if (!iso) return '未排期';
		const d = new Date(iso);
		if (Number.isNaN(d.getTime())) return '未排期';
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
	}

	/** 保存比赛时间 */
	async function saveSchedule(match: any) {
		if (!matchTimeInput) { error('请选择比赛时间'); return; }
		submitting = match.id;
		try {
			await api.put(`/matches/${match.id}/schedule`, { scheduled_at: new Date(matchTimeInput).toISOString() });
			matches = await api.get<any[]>(`/tournaments/${data.tournament.id}/matches`).then(r => Array.isArray(r) ? r : []);
			success('比赛时间已更新');
		} catch (e: any) {
			error(e.message || '保存失败');
		} finally {
			submitting = null;
		}
	}

	async function submitScore(match: any) {
		submitting = match.id;
		// 只提交已录胜者的局次：0-0 未填写/平局的局次不上送，
		// 服务端按 game_number 更新既有局、保留未提交的局，已录入比分不会被重置。
		const games = Object.entries(gameScores).flatMap(([idx, s]) => {
			const gameNumber = Number(idx) + 1;
			let winnerId: string | null = null;
			if (s.home > s.away) winnerId = teamId(match, 1);
			else if (s.away > s.home) winnerId = teamId(match, 2);
			if (!winnerId) return [];
			return [{ game_number: gameNumber, winner_id: winnerId }];
		});
		if (games.length === 0) {
			error('请先填写至少一局比分');
			submitting = null;
			return;
		}
		try {
			await api.put(`/matches/${match.id}/score`, { games });
			matches = await api.get<any[]>(`/tournaments/${data.tournament.id}/matches`).then(r => Array.isArray(r) ? r : []);
			editingMatch = null;
			justCompleted = match.id;
			success('比分已提交');
			setTimeout(() => { justCompleted = null; }, 800);
		} catch (e: any) {
			error(e.message);
		} finally {
			submitting = null;
		}
	}

	async function generateNextRound() {
		generating = true;
		try {
			await api.post(`/tournaments/${data.tournament.id}/generate-next-round`);
			matches = await api.get<any[]>(`/tournaments/${data.tournament.id}/matches`).then(r => Array.isArray(r) ? r : []);
			success('下一轮已生成');
		} catch (e: any) {
			error(e.message);
		} finally {
			generating = false;
		}
	}

	const t = $derived(data.tournament);
</script>

<svelte:head>
	<title>{t.name} — 比赛管理 — Tournix</title>
</svelte:head>

<div class="animate-enter">
	<div class="mb-6">
		<BackLink href="/admin/tournaments/{t.id}">← 返回赛事</BackLink>
	</div>
	<PageHeader title="比赛管理" subtitle={t.name} />

	{#if matches.length > 0}
		<div class="flex flex-wrap items-center gap-1.5 mb-6" role="tablist" aria-label="比赛状态筛选">
			{#each [
				{ value: 'all', label: '全部', count: matches.length },
				{ value: 'pending', label: '待录分', count: pendingCount },
				{ value: 'completed', label: '已结束', count: completedCount },
			] as opt}
				<button
					type="button"
					role="tab"
					aria-selected={statusFilter === opt.value}
					onclick={() => (statusFilter = opt.value as 'all' | 'pending' | 'completed')}
					class="px-3 py-1.5 text-xs font-semibold border transition-colors duration-150 {statusFilter === opt.value ? 'bg-black text-white border-black' : 'bg-white text-black border-neutral-200 hover:border-black hover:bg-neutral-50'}"
				>
					{opt.label}
					<span class="ml-1 opacity-70 tabular-nums">{opt.count}</span>
				</button>
			{/each}
		</div>
	{/if}

	{#if canGenerateNextRound}
		<div class="mb-6 border border-black bg-neutral-50 p-4 flex items-center justify-between animate-enter-scale">
			<div class="flex items-center gap-3">
				<span class="w-1.5 h-1.5 bg-accent status-dot" aria-hidden="true"></span>
				<span class="text-sm font-bold text-black">当前轮次已全部结束，可以生成下一轮对阵</span>
			</div>
			<Button onclick={generateNextRound} disabled={generating} en="Next Round">
			{generating ? '生成中...' : '生成下一轮 →'}
		</Button>
		</div>
	{/if}

	{#if matches.length === 0}
		<EmptyState icon={ClipboardList} title="尚未生成赛程" description="请先返回赛事页面生成赛程" class="py-16 bg-neutral-50" />
	{:else if filteredMatches.length === 0}
		<EmptyState icon={ClipboardList} title="当前筛选下暂无比赛" description="切换到「全部」查看其他场次" class="py-12 bg-neutral-50" />
	{:else}
		{#each grouped() as group, gi}
			<div class="mb-8 animate-enter" style="animation-delay:{gi * 60}ms">
				<div class="flex items-baseline gap-3 mb-3">
					<span class="text-xs font-bold uppercase tracking-widest text-neutral-500">{group.stageName}</span>
					<span class="font-black text-lg md:text-xl tracking-tight">第 {group.round} 轮</span>
				</div>				<div class="space-y-2">
					{#each group.matches as match, mi}
						{@const win = winnerSide(match)}
						{@const decided = win !== null}
						<div class="relative border border-black bg-white p-4 {justCompleted === match.id ? 'animate-flash' : ''} {decided ? 'border-l-2 border-l-black' : ''} transition-colors duration-150">
							{#if match.scheduled_at && editingMatch !== match.id}
								<div class="mb-2 flex items-center gap-1.5 text-xs font-bold text-neutral-500">
									<span class="inline-block w-1.5 h-1.5 bg-accent" aria-hidden="true"></span>
									比赛时间：{fmtTime(match.scheduled_at)}
								</div>
							{/if}
							<div class="flex items-center justify-between">
								<div class="flex items-center gap-4 flex-1">
									<div class="flex-1 text-sm text-right {win === 1 ? 'font-semibold' : win === 2 ? 'opacity-40 font-medium' : 'font-bold'}">
										{match.team1?.name ?? match.team1Name ?? 'TBD'}
									</div>
									<div class="px-3 py-1 bg-black text-white text-sm font-bold tabular-nums {justCompleted === match.id ? 'animate-pop' : ''}">
										{match.team1Score ?? match.team1_score ?? 0} : {match.team2Score ?? match.team2_score ?? 0}
									</div>
									<div class="flex-1 text-sm {win === 2 ? 'font-semibold' : win === 1 ? 'opacity-40 font-medium' : 'font-bold'}">
										{match.team2?.name ?? match.team2Name ?? 'TBD'}
									</div>
								</div>
								<div class="ml-4 flex items-center gap-2 shrink-0 flex-wrap justify-end">
								{#if teamId(match, 1) && teamId(match, 2)}
									<button
										type="button"
										onclick={() => copyMatchOverlay(match.id)}
										title="复制本场 OBS 比分条链接"
										class="px-2 py-1 text-[11px] font-bold text-neutral-600 border border-neutral-200 hover:border-black hover:text-black inline-flex items-center gap-1 transition-colors duration-150"
									>
										<Radio size={11} class="text-accent shrink-0" aria-hidden="true" />
										<Copy size={10} class="shrink-0" aria-hidden="true" />
										OBS
									</button>
								{/if}
								{#if match.status === 'completed' || match.status === 'walkthrough'}
									<span class="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
										{match.status === 'walkthrough' ? '判负/轮空' : '已结束'}
									</span>
									{#if t.status !== 'cancelled'}
										<button
											type="button"
											onclick={() => resetMatch(match)}
											disabled={submitting === match.id}
											class="px-2.5 py-1 text-xs font-bold text-accent border border-accent hover:bg-accent hover:text-white disabled:opacity-50 inline-flex items-center gap-1 transition-colors duration-150"
										>
											<RotateCcw size={11} class="shrink-0" aria-hidden="true" />
											撤销 / 重录
										</button>
									{/if}
								{:else if editingMatch === match.id}
									<button onclick={() => editingMatch = null} class="text-sm font-bold text-neutral-500 border-b border-neutral-500 hover:text-black hover:border-black transition-colors duration-150">
										← 取消
									</button>
								{:else if !teamId(match, 1) || !teamId(match, 2)}
									<span class="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
										<span class="w-1.5 h-1.5 bg-neutral-400 status-dot"></span>
										待定
									</span>
								{:else}
									<button onclick={() => startEdit(match)}
										class="px-3 py-1 text-sm font-bold text-black border border-black hover:bg-neutral-100 transition-colors duration-150 press">
										录入比分 →
									</button>
								{/if}
	</div>
						</div>
							{#if editingMatch === match.id}
								<div class="mt-4 pt-4 border-t border-neutral-200 space-y-4">
									<!-- 比赛时间编辑 -->
									<div class="flex items-center gap-3 flex-wrap">
										<label for="match-time-{match.id}" class="text-xs font-semibold uppercase tracking-widest text-neutral-500 shrink-0">比赛时间</label>
										<Input id="match-time-{match.id}" type="datetime-local" bind:value={matchTimeInput} class="w-auto min-w-[200px]" />
										<Button onclick={() => saveSchedule(match)} disabled={submitting === match.id} en="Save" class="rounded-none text-xs">
											{submitting === match.id ? '保存中...' : '保存时间'}
										</Button>
									</div>
									<div class="space-y-2.5">
										{#each Object.entries(gameScores) as [idx]}
											{@const i = Number(idx)}
											{@const t1Name = match.team1?.name ?? match.team1Name ?? '队伍1'}
											{@const t2Name = match.team2?.name ?? match.team2Name ?? '队伍2'}
											{@const pick = gameScores[i].home > gameScores[i].away ? 1 : gameScores[i].away > gameScores[i].home ? 2 : 0}
											<div class="flex flex-col sm:flex-row sm:items-center gap-2">
												<span class="text-xs text-neutral-500 font-semibold w-14 shrink-0">第 {i + 1} 局</span>
												<div class="grid grid-cols-3 flex-1 max-w-md border border-black">
													<button
														type="button"
														onclick={() => (gameScores[i] = { home: 1, away: 0 })}
														class="px-2.5 py-1.5 text-xs font-bold truncate transition-colors duration-150 {pick === 1 ? 'bg-black text-white' : 'bg-white text-black hover:bg-neutral-100'}"
													>{t1Name} 胜</button>
													<button
														type="button"
														onclick={() => (gameScores[i] = { home: 0, away: 0 })}
														class="px-2.5 py-1.5 text-xs font-bold border-x border-black transition-colors duration-150 {pick === 0 ? 'bg-neutral-200 text-black' : 'bg-white text-neutral-500 hover:bg-neutral-100'}"
													>未决</button>
													<button
														type="button"
														onclick={() => (gameScores[i] = { home: 0, away: 1 })}
														class="px-2.5 py-1.5 text-xs font-bold truncate transition-colors duration-150 {pick === 2 ? 'bg-black text-white' : 'bg-white text-black hover:bg-neutral-100'}"
													>{t2Name} 胜</button>
												</div>
											</div>
										{/each}
									</div>
									<div class="flex items-center justify-between gap-3 flex-wrap pt-2">
										<div class="text-xs font-semibold text-neutral-600 tabular-nums">
											当前总比分：
											<span class="text-black">{match.team1?.name ?? match.team1Name ?? '队伍1'} {draftScoreSummary.home} : {draftScoreSummary.away} {match.team2?.name ?? match.team2Name ?? '队伍2'}</span>
										</div>
										<div class="flex items-center gap-2 flex-wrap">
											{#if match.status === 'in_progress'}
												<button
													type="button"
													onclick={() => resetMatch(match)}
													disabled={submitting === match.id}
													class="px-3 py-2 text-xs font-bold text-neutral-600 border border-neutral-200 hover:border-black hover:text-black inline-flex items-center gap-1 transition-colors duration-150"
												>
													<RotateCcw size={12} aria-hidden="true" />
													清空比分
												</button>
											{/if}
											<Button onclick={() => submitScore(match)} disabled={submitting === match.id} en="Submit">
												<ArrowRight size={14} class="shrink-0" aria-hidden="true" />
												{submitting === match.id ? '提交中...' : '提交比分'}
											</Button>
										</div>
									</div>
									<!-- 快速判负（弃权 W/O） -->
									{#if teamId(match, 1) && teamId(match, 2)}
										{@const t1Id = teamId(match, 1)!}
										{@const t2Id = teamId(match, 2)!}
										{@const t1Name = match.team1?.name ?? match.team1Name ?? '队伍1'}
										{@const t2Name = match.team2?.name ?? match.team2Name ?? '队伍2'}
										<div class="pt-3 border-t border-neutral-200 flex flex-wrap items-center gap-2">
											<span class="inline-flex items-center gap-1 text-[11px] font-black text-neutral-500 mr-1">
												<Flag size={12} class="text-accent shrink-0" aria-hidden="true" />
												快速判负 (W/O)
											</span>
											<button
												type="button"
												onclick={() => forfeitMatch(match, t1Id, t1Name)}
												disabled={submitting === match.id}
												class="px-2.5 py-1 text-xs font-bold border border-accent text-accent hover:bg-accent hover:text-white disabled:opacity-50 transition-colors duration-150"
											>判 {t1Name} 胜</button>
											<button
												type="button"
												onclick={() => forfeitMatch(match, t2Id, t2Name)}
												disabled={submitting === match.id}
												class="px-2.5 py-1 text-xs font-bold border border-accent text-accent hover:bg-accent hover:text-white disabled:opacity-50 transition-colors duration-150"
											>判 {t2Name} 胜</button>
										</div>
									{/if}
								</div>
							{/if}
						</div>
					{/each}
				</div>
			</div>
		{/each}
	{/if}
</div>
