<script lang="ts">
	import { onMount } from 'svelte';
	import { GitFork, LayoutList } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import BracketCanvas from '$lib/components/BracketCanvas.svelte';
	import { api } from '$lib/api/client';

	let { data } = $props();
	let canvasRef: BracketCanvas | undefined = $state();
	let exporting = $state(false);

	// 实时刷新状态（避免 $effect 初始空闪烁，直接用 $derived 默认回退）
	let liveBracket = $state<any | null>(null);
	const stages: any[] = $derived((liveBracket ?? data.bracket)?.stages ?? []);

	$effect(() => {
		data.tournament?.id;
		liveBracket = null;
	});

	let refreshing = $state(false);
	let autoRefresh = $state(false);
	let lastUpdated = $state<string>('');
	let refreshTimer: ReturnType<typeof setInterval> | undefined;

	$effect(() => {
		if (data.tournament?.status === 'ongoing' && !lastUpdated) {
			autoRefresh = true;
		}
	});

	async function refreshBracket() {
		if (refreshing || !data.tournament?.id) return;
		refreshing = true;
		try {
			const res = await api.get<any>(`/tournaments/${data.tournament.id}/bracket`);
			if (res && Array.isArray(res.stages)) {
				liveBracket = res;
				const now = new Date();
				lastUpdated = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
			}
		} catch {
			// 静默忽略网络抖动
		} finally {
			refreshing = false;
		}
	}

	function toggleAutoRefresh() {
		autoRefresh = !autoRefresh;
	}

	$effect(() => {
		if (refreshTimer) {
			clearInterval(refreshTimer);
			refreshTimer = undefined;
		}
		if (!autoRefresh) return;
		refreshTimer = setInterval(() => {
			if (document.visibilityState === 'visible') {
				refreshBracket();
			}
		}, 15000);
		return () => {
			if (refreshTimer) clearInterval(refreshTimer);
		};
	});

	// 视图模式：桌面默认完整树状图，移动端默认轮次卡片视图
	let viewMode = $state<'tree' | 'rounds'>('tree');
	let selectedStageIdx = $state(0);
	let selectedRoundIdx = $state(0);

	onMount(() => {
		if (window.innerWidth < 768) {
			viewMode = 'rounds';
		}
		const now = new Date();
		lastUpdated = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
	});

	function normalizedStage(s: any) {
		if (!s) return s;
		return {
			...s,
			type: s.type ?? s.stageType ?? s.stage_type,
			name: s.name ?? s.stageName ?? s.stage_name,
		};
	}

	const activeStage = $derived(normalizedStage(stages[selectedStageIdx] ?? stages[0]));
	const activeRounds = $derived((activeStage?.rounds ?? []).filter((r: any) => (r.matches ?? []).length > 0));
	const safeRoundIdx = $derived(Math.min(selectedRoundIdx, Math.max(activeRounds.length - 1, 0)));
	const activeRound = $derived(activeRounds[safeRoundIdx] ?? null);
	const isElimStage = $derived(activeStage && activeStage.type !== 'swiss' && activeStage.type !== 'round_robin');

	function logoUrlOf(t: any) {
		return t?.logoUrl ?? t?.logo_url ?? null;
	}
	function logoEmojiOf(t: any) {
		return t?.logoEmoji ?? t?.logo_emoji ?? null;
	}
	function sortRound(matches: any[]): any[] {
		return [...matches].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
	}

	function getWinner(m: any): any | null {
		if (!m) return null;
		const status = m.status;
		if (status !== 'completed' && status !== 'walkthrough') return null;

		const wid = m.winner_id ?? m.winnerId;
		if (wid) {
			if (m.team1?.id === wid) return m.team1;
			if (m.team2?.id === wid) return m.team2;
		}
		const s1 = m.team1_score ?? 0;
		const s2 = m.team2_score ?? 0;
		if (s1 > s2 && m.team1) return m.team1;
		if (s2 > s1 && m.team2) return m.team2;
		if (status === 'walkthrough') {
			if (m.team1 && !m.team2) return m.team1;
			if (!m.team1 && m.team2) return m.team2;
		}
		return null;
	}

	function gamesSummary(m: any): string {
		const games = m?.games;
		if (!games || games.length === 0) return '';
		let t1 = 0;
		let t2 = 0;
		for (const g of games) {
			if (g.winner_id == null) continue;
			if (m.team1 && g.winner_id === m.team1.id) t1++;
			else if (m.team2 && g.winner_id === m.team2.id) t2++;
		}
		if (t1 === 0 && t2 === 0) return `BO${games.length}`;
		return `BO${games.length} · ${t1}-${t2}`;
	}

	function roundLabel(r: number, total: number, stageType?: string): string {
		if (stageType === 'grand_final') return '总决赛';
		if (stageType === 'losers_bracket') {
			if (r >= total) return '败者组决赛';
			if (total >= 2 && r === total - 1) return '败者组半决赛';
			return `败者组 R${r}`;
		}
		if (stageType === 'winners_bracket' && data.tournament?.format !== 'single_elim') {
			if (r >= total) return '胜者组决赛';
			if (total - r === 1) return '胜者组半决赛';
			if (total - r === 2) return '胜者组 1/4 决赛';
			return `胜者组 R${r}`;
		}
		if (r >= total) return '决赛';
		if (total - r === 1) return '半决赛';
		if (total - r === 2) return '1/4 决赛';
		if (total - r === 3) return '1/8 决赛';
		if (total - r === 4) return '1/16 决赛';
		return `第 ${r} 轮`;
	}

	async function exportImage() {
		if (!canvasRef) return;
		exporting = true;
		try {
			await canvasRef.exportPng(`${data.tournament.name}-bracket.png`);
		} catch (e: any) {
			alert('导出失败: ' + (e?.message ?? e));
		} finally {
			exporting = false;
		}
	}
</script>

<svelte:head>
	<title>{data.tournament.name} — 赛程图 — Tournix</title>
</svelte:head>

<div class="min-h-screen bg-[#f4f5f7] font-sans flex flex-col">
	<div
		class="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-zinc-200 px-4 md:px-6 py-3 flex items-center justify-between gap-3 shadow-xs"
	>
		<div class="flex items-center gap-3 md:gap-4 min-w-0">
			<a
				href="/tournaments/{data.tournament.id}"
				onclick={(e) => {
					if (window.history.length > 1) {
						e.preventDefault();
						window.history.back();
					}
				}}
				class="shrink-0 text-sm font-medium text-zinc-600 hover:text-zinc-950 transition-colors"
			>
				← 返回详情
			</a>
			<span class="h-4 w-px bg-zinc-200 shrink-0 hidden sm:block" aria-hidden="true"></span>
			<div class="min-w-0">
				<h1 class="font-bold text-base md:text-lg tracking-tight text-zinc-950 truncate">
					{data.tournament.name} — 赛程图
				</h1>
				{#if lastUpdated && viewMode === 'tree'}
					<div class="text-[11px] font-medium text-zinc-400 tabular-nums hidden sm:block">
						更新于 {lastUpdated}{autoRefresh ? ' · 自动刷新中 (15s)' : ''}
					</div>
				{/if}
			</div>
		</div>
		<div class="flex items-center gap-2 shrink-0 flex-wrap justify-end">
			<div class="flex items-center rounded-lg bg-zinc-100 p-0.5 border border-zinc-200" role="tablist" aria-label="赛程视图切换">
				<button
					type="button"
					role="tab"
					aria-selected={viewMode === 'tree'}
					onclick={() => (viewMode = 'tree')}
					class="px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-all {viewMode === 'tree' ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-600 hover:text-zinc-950'}"
				>
					<GitFork size={13} class="shrink-0" aria-hidden="true" />
					<span class="hidden sm:inline">树状图</span>
				</button>
				<button
					type="button"
					role="tab"
					aria-selected={viewMode === 'rounds'}
					onclick={() => (viewMode = 'rounds')}
					class="px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-all {viewMode === 'rounds' ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-600 hover:text-zinc-950'}"
				>
					<LayoutList size={13} class="shrink-0" aria-hidden="true" />
					<span class="hidden sm:inline">轮次卡片</span>
				</button>
			</div>
			{#if viewMode === 'tree' && stages.length > 0}
				<Button
					onclick={exportImage}
					disabled={exporting}
					size="sm"
					class="shrink-0"
					aria-label="导出赛程图为图片"
				>
					{exporting ? '导出中...' : '导出图片'}
				</Button>
			{/if}
		</div>
	</div>

	{#if viewMode === 'rounds'}
		<div class="p-4 md:p-6 max-w-3xl mx-auto w-full">
			{#if stages.length === 0}
				<EmptyState icon={GitFork} title="暂无赛程数据" class="py-20 bg-white border border-zinc-200" />
			{:else}
				{#if stages.length > 1}
					<div class="flex flex-wrap gap-1.5 mb-4">
						{#each stages as rs, si}
							{@const st = normalizedStage(rs)}
							<button
								type="button"
								onclick={() => { selectedStageIdx = si; selectedRoundIdx = 0; }}
								class="px-3 py-1.5 text-xs font-bold border transition-colors duration-150 {selectedStageIdx === si ? 'bg-zinc-950 text-white border-zinc-200' : 'bg-white text-zinc-950 border-zinc-200 hover:border-zinc-200'}"
							>
								{st.name}
							</button>
						{/each}
					</div>
				{/if}

				{#if activeRounds.length > 0}
					<div class="flex gap-1.5 overflow-x-auto pb-2 mb-4" role="tablist" aria-label="轮次切换">
						{#each activeRounds as r, ri}
							<button
								type="button"
								role="tab"
								aria-selected={safeRoundIdx === ri}
								onclick={() => (selectedRoundIdx = ri)}
								class="px-3 py-2 text-xs font-bold border whitespace-nowrap shrink-0 transition-colors duration-150 {safeRoundIdx === ri ? 'bg-accent text-white border-accent' : 'bg-white text-zinc-950 border-zinc-200 hover:bg-zinc-50'}"
							>
								{isElimStage ? roundLabel(r.round, activeRounds.length, activeStage?.type) : `第 ${r.round} 轮`}
								<span class="ml-1 opacity-70 tabular-nums">{r.matches.length}</span>
							</button>
						{/each}
					</div>

					<div class="space-y-3">
						{#each sortRound(activeRound?.matches ?? []) as m}
							{@const winner = getWinner(m)}
							{@const t1Win = !!(winner && m.team1 && winner.id === m.team1.id)}
							{@const t2Win = !!(winner && m.team2 && winner.id === m.team2.id)}
							{@const ongoing = m.status === 'in_progress'}
							{@const isForfeit = m.status === 'walkthrough' && !!m.team1 && !!m.team2}
							{@const isBye = m.status === 'walkthrough' && (!m.team1 || !m.team2)}
							{@const isThird =
								isElimStage &&
								safeRoundIdx === activeRounds.length - 1 &&
								(m.position ?? 0) === 1 &&
								(m.bracket_pos ?? m.bracketPos) == null}
							<div class="border-2 {ongoing ? 'border-accent' : 'border-zinc-200'} bg-white">
								<div class="flex items-center justify-between px-3 py-1.5 border-b border-zinc-200 bg-zinc-50">
									<span class="text-[10px] font-bold uppercase tracking-widest {ongoing ? 'text-accent' : isForfeit ? 'text-amber-700' : 'text-zinc-500'} inline-flex items-center gap-1.5">
										{#if isThird}
											<span class="px-1 py-0.5 bg-zinc-200 text-zinc-950 text-[9px]">季军赛</span>
										{/if}
										{#if ongoing}
											<span class="w-1.5 h-1.5 rounded-full bg-accent status-dot" aria-hidden="true"></span>
											LIVE 进行中
										{:else if m.status === 'completed'}
											已结束
										{:else if isForfeit}
											弃权 W/O
										{:else if isBye}
											轮空 BYE
										{:else}
											待赛
										{/if}
									</span>
									{#if gamesSummary(m)}
										<span class="text-[10px] font-bold text-zinc-500 tabular-nums">{gamesSummary(m)}</span>
									{/if}
								</div>
								<div class="divide-y divide-zinc-200">
									<div class="flex items-center gap-2.5 pl-0 pr-3 h-12 {t1Win ? 'font-bold bg-zinc-50' : t2Win ? 'text-zinc-400' : 'font-bold'}">
										<span class="w-1 h-full shrink-0 {t1Win ? 'bg-zinc-950' : ''}" aria-hidden="true"></span>
										<span class="w-6 text-[10px] font-bold text-zinc-400 tabular-nums shrink-0">{m.team1?.seed != null ? `#${m.team1.seed}` : ''}</span>
										{#if logoUrlOf(m.team1)}
											<img src={logoUrlOf(m.team1)} alt="" class="w-5 h-5 object-contain shrink-0" loading="lazy" />
										{:else if logoEmojiOf(m.team1)}
											<span class="w-5 h-5 flex items-center justify-center text-sm shrink-0" aria-hidden="true">{logoEmojiOf(m.team1)}</span>
										{/if}
										<span class="flex-1 min-w-0 truncate text-sm {!m.team1 ? 'italic font-normal text-zinc-400' : ''}">{m.team1 ? m.team1.name : 'TBD'}</span>
										<span class="w-9 h-7 flex items-center justify-center text-sm font-bold tabular-nums shrink-0 {t1Win ? 'bg-zinc-950 text-white' : 'bg-zinc-100 text-zinc-500'}">
											{isForfeit && t1Win ? 'W' : isBye && t1Win ? 'BYE' : m.team1_score ?? 0}
										</span>
									</div>
									<div class="flex items-center gap-2.5 pl-0 pr-3 h-12 {t2Win ? 'font-bold bg-zinc-50' : t1Win ? 'text-zinc-400' : 'font-bold'}">
										<span class="w-1 h-full shrink-0 {t2Win ? 'bg-zinc-950' : ''}" aria-hidden="true"></span>
										<span class="w-6 text-[10px] font-bold text-zinc-400 tabular-nums shrink-0">{m.team2?.seed != null ? `#${m.team2.seed}` : ''}</span>
										{#if logoUrlOf(m.team2)}
											<img src={logoUrlOf(m.team2)} alt="" class="w-5 h-5 object-contain shrink-0" loading="lazy" />
										{:else if logoEmojiOf(m.team2)}
											<span class="w-5 h-5 flex items-center justify-center text-sm shrink-0" aria-hidden="true">{logoEmojiOf(m.team2)}</span>
										{/if}
										<span class="flex-1 min-w-0 truncate text-sm {!m.team2 ? 'italic font-normal text-zinc-400' : ''}">{m.team2 ? m.team2.name : 'TBD'}</span>
										<span class="w-9 h-7 flex items-center justify-center text-sm font-bold tabular-nums shrink-0 {t2Win ? 'bg-zinc-950 text-white' : 'bg-zinc-100 text-zinc-500'}">
											{isForfeit && t2Win ? 'W' : isBye && t2Win ? 'BYE' : m.team2_score ?? 0}
										</span>
									</div>
								</div>
							</div>
						{/each}
					</div>
				{:else}
					<EmptyState icon={GitFork} title="当前阶段暂无比赛" class="py-16 bg-white border border-zinc-200" />
				{/if}
			{/if}
		</div>
	{:else}
		<div class="p-3 md:p-6 flex-1 animate-enter">
			<BracketCanvas
				bind:this={canvasRef}
				tournament={data.tournament}
				{stages}
				onRefresh={refreshBracket}
				{refreshing}
				{autoRefresh}
				onToggleAutoRefresh={toggleAutoRefresh}
			/>
		</div>
	{/if}
</div>
