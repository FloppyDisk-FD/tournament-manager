<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { Trophy } from 'lucide-svelte';

	const tournamentId = $derived(page.params.id ?? '');
	const theme = $derived((page.url.searchParams.get('theme') ?? 'transparent') as 'transparent' | 'dark' | 'light');
	const showHeader = $derived(page.url.searchParams.get('header') !== '0');
	const scale = $derived.by(() => {
		const raw = Number(page.url.searchParams.get('scale') ?? '1');
		if (!Number.isFinite(raw)) return 1;
		return Math.min(1.5, Math.max(0.5, raw));
	});

	let tournament = $state<any>(null);
	let bracket = $state<any>(null);
	let loading = $state(true);

	const stages: any[] = $derived(bracket?.stages ?? []);
	const normStages = $derived(stages.map(normalizedStage));
	const isLight = $derived(theme === 'light');
	const bgClass = $derived(
		theme === 'dark' ? 'bg-neutral-950 min-h-screen' : theme === 'light' ? 'bg-white min-h-screen' : 'bg-transparent min-h-screen'
	);

	const useDoubleElimLayout = $derived(
		normStages.some((s) => s.type === 'winners_bracket') &&
			normStages.some((s) => s.type === 'losers_bracket')
	);
	const deWinners = $derived(normStages.find((s) => s.type === 'winners_bracket') ?? null);
	const deLosers = $derived(normStages.find((s) => s.type === 'losers_bracket') ?? null);
	const deGrandFinal = $derived(normStages.find((s) => s.type === 'grand_final') ?? null);

	async function fetchBracket() {
		if (!tournamentId) return;
		try {
			const [tRes, bRes] = await Promise.all([
				fetch(`/api/v1/tournaments/${tournamentId}`),
				fetch(`/api/v1/tournaments/${tournamentId}/bracket`),
			]);
			if (tRes.ok) tournament = await tRes.json();
			if (bRes.ok) bracket = await bRes.json();
		} catch {
			// OBS 轮询期间静默重试
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		fetchBracket();
		const timer = setInterval(fetchBracket, 5000);
		return () => clearInterval(timer);
	});

	const CARD_H = 74;
	const GAP = 24;
	const COL_W = 210;
	const COL_W_FINAL = 230;
	const COL_GAP = 48;
	const HEADER_H = 30;

	function normalizedStage(s: any) {
		if (!s) return s;
		return {
			...s,
			type: s.type ?? s.stageType ?? s.stage_type,
			name: s.name ?? s.stageName ?? s.stage_name,
		};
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

	function roundLabel(r: number, total: number, stageType?: string): string {
		if (stageType === 'grand_final') return '总决赛';
		if (stageType === 'losers_bracket') {
			if (r >= total) return '败者组决赛';
			return `LB R${r}`;
		}
		if (r >= total) return '决赛';
		if (total - r === 1) return '半决赛';
		if (total - r === 2) return '1/4 决赛';
		if (total - r === 3) return '1/8 决赛';
		return `R${r}`;
	}

	function logoUrlOf(t: any) {
		return t?.logoUrl ?? t?.logo_url ?? null;
	}
	function logoEmojiOf(t: any) {
		return t?.logoEmoji ?? t?.logo_emoji ?? null;
	}

	function computeOverlayLayout(stage: any) {
		const rawRounds = (stage.rounds ?? []).filter((r: any) => (r.matches ?? []).length > 0);
		if (rawRounds.length === 0) {
			return {
				mainRounds: [] as any[],
				thirdPlaceMatch: null as any | null,
				thirdTop: 0,
				H: CARD_H + GAP,
				treeWidth: COL_W,
				totalHeight: HEADER_H + CARD_H + GAP,
				edges: [] as { d: string; decided: boolean; key: string }[],
			};
		}

		let thirdPlaceMatch: any | null = null;
		const mainRoundsRaw = rawRounds.map((r: any, ri: number) => {
			const sorted = sortRound(r.matches ?? []);
			const isLast = ri === rawRounds.length - 1;
			if (isLast && sorted.length === 2) {
				const second = sorted[1];
				if ((second.position ?? 1) === 1 && (second.bracket_pos ?? second.bracketPos) == null) {
					thirdPlaceMatch = second;
					return { ...r, matches: [sorted[0]] };
				}
			}
			return { ...r, matches: sorted };
		});

		const maxMatches = Math.max(1, ...mainRoundsRaw.map((r: any) => r.matches.length));
		const H = maxMatches * (CARD_H + GAP);

		let cursorX = 0;
		const mainRounds = mainRoundsRaw.map((r: any, ri: number) => {
			const isLast = ri === mainRoundsRaw.length - 1;
			const colW = isLast ? COL_W_FINAL : COL_W;
			const colX = cursorX;
			cursorX += colW + (isLast ? 0 : COL_GAP);
			const n = Math.max(r.matches.length, 1);
			return {
				round: r.round,
				matches: r.matches as any[],
				label: roundLabel(r.round, mainRoundsRaw.length, stage.type),
				isLast,
				colX,
				colW,
				pitch: H / n,
			};
		});

		const finalR = mainRounds[mainRounds.length - 1];
		const treeWidth = finalR ? finalR.colX + finalR.colW : COL_W;
		const finalCenterY = finalR ? 0.5 * finalR.pitch : H / 2;

		const coords = new Map<string, { xLeft: number; xRight: number; y: number; ri: number }>();
		for (let ri = 0; ri < mainRounds.length; ri++) {
			const r = mainRounds[ri];
			for (let mi = 0; mi < r.matches.length; mi++) {
				const m = r.matches[mi];
				coords.set(m.id, {
					xLeft: r.colX,
					xRight: r.colX + r.colW,
					y: (mi + 0.5) * r.pitch,
					ri,
				});
			}
		}

		const edges: { d: string; decided: boolean; key: string }[] = [];
		for (let ri = 0; ri < mainRounds.length; ri++) {
			const r = mainRounds[ri];
			const nextR = mainRounds[ri + 1];
			const n = r.matches.length;
			for (let mi = 0; mi < n; mi++) {
				const m = r.matches[mi];
				const src = coords.get(m.id);
				if (!src) continue;
				const nextId = m.next_match_id ?? m.nextMatchId;
				let dst = nextId ? coords.get(nextId) : undefined;
				if (!dst && nextR && !nextId) {
					if (nextR.matches.length * 2 === n && nextR.matches[Math.floor(mi / 2)]) {
						dst = coords.get(nextR.matches[Math.floor(mi / 2)].id);
					} else if (nextR.matches.length === n && nextR.matches[mi]) {
						dst = coords.get(nextR.matches[mi].id);
					}
				}
				if (dst && dst.ri > ri) {
					const midX = dst.ri === ri + 1 ? src.xRight + COL_GAP / 2 : src.xRight + COL_GAP * 0.45;
					const d =
						Math.abs(src.y - dst.y) < 0.5
							? `M ${src.xRight} ${src.y} H ${dst.xLeft}`
							: `M ${src.xRight} ${src.y} H ${midX} V ${dst.y} H ${dst.xLeft}`;
					edges.push({ d, decided: !!getWinner(m), key: `${m.id}->${nextId ?? `${ri + 1}-${mi}`}` });
				}
			}
		}

		const thirdTop = thirdPlaceMatch ? Math.max(H + 12, finalCenterY + CARD_H / 2 + 36) : 0;
		const totalHeight = thirdPlaceMatch ? HEADER_H + Math.max(H, thirdTop + 18 + CARD_H) : HEADER_H + H;

		return { mainRounds, thirdPlaceMatch, thirdTop, H, treeWidth, totalHeight, edges };
	}
</script>

<svelte:head>
	<title>{tournament?.name ? `${tournament.name} — 纯净赛程图` : 'OBS 纯净赛程图'} — Tournix</title>
</svelte:head>

{#snippet overlayMatchCard(m: any, isFinal: boolean, width: number)}
	{@const winner = getWinner(m)}
	{@const t1 = m.team1?.id ? m.team1 : null}
	{@const t2 = m.team2?.id ? m.team2 : null}
	{@const t1Win = !!(winner && t1 && winner.id === t1.id)}
	{@const t2Win = !!(winner && t2 && winner.id === t2.id)}
	{@const live = m.status === 'in_progress'}
	{@const isForfeit = m.status === 'walkthrough' && !!t1 && !!t2}
	{@const scoreEmpty = !live && m.status === 'pending' && (m.team1_score ?? 0) === 0 && (m.team2_score ?? 0) === 0}
	<div
		class="relative border-2 {live ? 'border-accent shadow-[0_0_0_1px_#dc2626]' : 'border-black'} {isLight ? 'bg-white text-black' : 'bg-neutral-950/95 text-white'} flex flex-col justify-center overflow-hidden"
		style="width:{width}px; height:{CARD_H}px;"
	>
		<div class="flex items-center h-1/2 border-b {isLight ? 'border-black/15' : 'border-white/15'} {t1Win ? 'font-black' : t2Win ? 'opacity-45 font-medium' : 'font-bold'}">
			<span class="w-[3px] h-full shrink-0 {t1Win ? (live ? 'bg-accent' : isLight ? 'bg-black' : 'bg-white') : ''}"></span>
			<div class="flex-1 min-w-0 flex items-center gap-1.5 px-2">
				<span class="w-5 text-[10px] tabular-nums {isLight ? 'text-neutral-400' : 'text-white/40'} shrink-0">{t1?.seed != null ? `#${t1.seed}` : ''}</span>
				{#if logoUrlOf(t1)}
					<img src={logoUrlOf(t1)} alt="" class="w-4 h-4 object-contain shrink-0 bg-white" />
				{:else if logoEmojiOf(t1)}
					<span class="text-xs leading-none shrink-0" aria-hidden="true">{logoEmojiOf(t1)}</span>
				{/if}
				<span class="flex-1 min-w-0 truncate text-xs {!t1 ? (isLight ? 'italic font-normal text-neutral-400' : 'italic font-normal text-white/35') : ''}">{t1 ? t1.name : 'TBD'}</span>
			</div>
			<span class="w-8 h-full flex items-center justify-center border-l {isLight ? 'border-black/15' : 'border-white/15'} text-sm font-black tabular-nums shrink-0 {t1Win ? (isLight ? 'bg-black text-white' : 'bg-white text-black') : live ? 'text-accent' : scoreEmpty ? (isLight ? 'text-neutral-300' : 'text-white/25') : ''}">
				{isForfeit && t1Win ? 'W' : scoreEmpty ? '—' : m.team1_score ?? 0}
			</span>
		</div>
		<div class="flex items-center h-1/2 {t2Win ? 'font-black' : t1Win ? 'opacity-45 font-medium' : 'font-bold'}">
			<span class="w-[3px] h-full shrink-0 {t2Win ? (live ? 'bg-accent' : isLight ? 'bg-black' : 'bg-white') : ''}"></span>
			<div class="flex-1 min-w-0 flex items-center gap-1.5 px-2">
				<span class="w-5 text-[10px] tabular-nums {isLight ? 'text-neutral-400' : 'text-white/40'} shrink-0">{t2?.seed != null ? `#${t2.seed}` : ''}</span>
				{#if logoUrlOf(t2)}
					<img src={logoUrlOf(t2)} alt="" class="w-4 h-4 object-contain shrink-0 bg-white" />
				{:else if logoEmojiOf(t2)}
					<span class="text-xs leading-none shrink-0" aria-hidden="true">{logoEmojiOf(t2)}</span>
				{/if}
				<span class="flex-1 min-w-0 truncate text-xs {!t2 ? (isLight ? 'italic font-normal text-neutral-400' : 'italic font-normal text-white/35') : ''}">{t2 ? t2.name : 'TBD'}</span>
			</div>
			<span class="w-8 h-full flex items-center justify-center border-l {isLight ? 'border-black/15' : 'border-white/15'} text-sm font-black tabular-nums shrink-0 {t2Win ? (isLight ? 'bg-black text-white' : 'bg-white text-black') : live ? 'text-accent' : scoreEmpty ? (isLight ? 'text-neutral-300' : 'text-white/25') : ''}">
				{isForfeit && t2Win ? 'W' : scoreEmpty ? '—' : m.team2_score ?? 0}
			</span>
		</div>
	</div>
{/snippet}

{#snippet overlayStage(stage: any)}
	{@const isElim = stage.type !== 'swiss' && stage.type !== 'round_robin'}
	<div class="flex flex-col shrink-0">
		{#if normStages.length > 1}
			<div class="mb-3 inline-flex items-center gap-2 px-2.5 py-1 bg-black text-white text-xs font-black w-fit">
				<span class="w-1.5 h-1.5 {stage.type === 'losers_bracket' || stage.type === 'grand_final' ? 'bg-accent' : 'bg-white'}" aria-hidden="true"></span>
				{stage.name}
			</div>
		{/if}
		{#if isElim}
			{@const layout = computeOverlayLayout(stage)}
			{@const undecidedCol = isLight ? '#a3a3a3' : 'rgba(255,255,255,0.3)'}
			{@const decidedCol = isLight ? '#000000' : '#ffffff'}
			<div class="relative shrink-0" style="width:{layout.treeWidth}px; height:{layout.totalHeight}px;">
				{#each layout.mainRounds as r}
					<div
						class="absolute top-0 text-[10px] font-black uppercase tracking-widest px-2 py-0.5 truncate {isLight ? 'bg-black text-white' : 'bg-neutral-900/90 text-white/85 border border-white/20'}"
						style="left:{r.colX}px; max-width:{r.colW}px;"
					>
						{r.label}
					</div>
				{/each}
				<svg
					class="absolute left-0 pointer-events-none overflow-visible"
					style="top:{HEADER_H}px; width:{layout.treeWidth}px; height:{layout.H}px;"
					viewBox="0 0 {layout.treeWidth} {layout.H}"
					aria-hidden="true"
				>
					{#each layout.edges.filter((e) => !e.decided) as edge (edge.key)}
						<path d={edge.d} fill="none" stroke={undecidedCol} stroke-width="1.5" stroke-dasharray="4 3" />
					{/each}
					{#each layout.edges.filter((e) => e.decided) as edge (edge.key)}
						<path d={edge.d} fill="none" stroke={decidedCol} stroke-width="2" />
					{/each}
				</svg>
				{#each layout.mainRounds as r}
					{#each r.matches as m, mi (m.id)}
						{@const centerY = (mi + 0.5) * r.pitch}
						<div class="absolute" style="left:{r.colX}px; top:{HEADER_H + centerY - CARD_H / 2}px;">
							{@render overlayMatchCard(m, r.isLast && mi === 0, r.colW)}
						</div>
					{/each}
				{/each}
				{#if layout.thirdPlaceMatch}
					{@const finalR = layout.mainRounds[layout.mainRounds.length - 1]}
					<div class="absolute" style="left:{finalR.colX}px; top:{HEADER_H + layout.thirdTop}px;">
						<div class="text-[9px] font-black uppercase tracking-widest mb-1 {isLight ? 'text-neutral-500' : 'text-white/60'}">季军赛</div>
						{@render overlayMatchCard(layout.thirdPlaceMatch, false, finalR.colW)}
					</div>
				{/if}
			</div>
		{:else}
			{@const rounds = (stage.rounds ?? []).filter((r: any) => (r.matches ?? []).length > 0)}
			<div class="flex gap-6">
				{#each rounds as round}
					<div class="flex flex-col gap-3 shrink-0">
						<div class="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 w-fit {isLight ? 'bg-black text-white' : 'bg-neutral-900/90 text-white/80 border border-white/20'}">
							第 {round.round} 轮
						</div>
						{#each sortRound(round.matches) as m (m.id)}
							{@render overlayMatchCard(m, false, COL_W)}
						{/each}
					</div>
				{/each}
			</div>
		{/if}
	</div>
{/snippet}

<div class="{bgClass} p-6 font-sans select-none overflow-hidden flex flex-col">
	{#if showHeader}
		<div class="flex items-center justify-between gap-4 mb-5">
			<div class="inline-flex items-center gap-3 px-4 py-2 bg-black text-white border-2 border-black shadow-[4px_4px_0_0_#dc2626]">
				<span class="w-2 h-2 rounded-full bg-accent status-dot shrink-0" aria-hidden="true"></span>
				<Trophy size={16} class="shrink-0" aria-hidden="true" />
				<span class="font-black text-base tracking-tight">{tournament?.name ?? 'TOURNIX'}</span>
			</div>
			<div class="px-2.5 py-1 bg-black text-white border border-black text-[10px] font-black uppercase tracking-widest shrink-0">
				POWERED BY TOURNIX
			</div>
		</div>
	{/if}

	{#if loading && normStages.length === 0}
		<div class="text-xs font-black uppercase tracking-widest {isLight ? 'text-neutral-500' : 'text-white/70'}">LOADING BRACKET…</div>
	{:else if normStages.length === 0}
		<div class="inline-block px-4 py-3 border-2 border-black {isLight ? 'bg-white text-black' : 'bg-neutral-950/90 text-white'} text-sm font-black">
			暂无赛程数据
		</div>
	{:else}
		<div class="origin-top-left" style="transform: scale({scale}); transform-origin: top left;">
			{#if useDoubleElimLayout}
				<div class="flex gap-12 items-center w-max">
					<div class="flex flex-col gap-8">
						{#if deWinners}
							{@render overlayStage(deWinners)}
						{/if}
						{#if deLosers}
							{@render overlayStage(deLosers)}
						{/if}
					</div>
					{#if deGrandFinal}
						{@render overlayStage(deGrandFinal)}
					{/if}
				</div>
			{:else}
				<div class="flex gap-10 flex-nowrap items-start w-max">
					{#each normStages as stage}
						{@render overlayStage(stage)}
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>
