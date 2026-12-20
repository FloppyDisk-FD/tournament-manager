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
	const isLight = $derived(theme === 'light');
	const bgClass = $derived(
		theme === 'dark' ? 'bg-neutral-950 min-h-screen' : theme === 'light' ? 'bg-white min-h-screen' : 'bg-transparent min-h-screen'
	);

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
	const COL_GAP = 48;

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
		if (m?.status !== 'completed') return null;
		if ((m.team1_score ?? 0) > (m.team2_score ?? 0)) return m.team1;
		if ((m.team2_score ?? 0) > (m.team1_score ?? 0)) return m.team2;
		return null;
	}

	function roundLabel(r: number, total: number): string {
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
</script>

<svelte:head>
	<title>{tournament?.name ? `${tournament.name} — 纯净赛程图` : 'OBS 纯净赛程图'} — Tournix</title>
</svelte:head>

{#snippet overlayMatchCard(m: any, isFinal: boolean)}
	{@const winner = getWinner(m)}
	{@const t1Win = !!(winner && m.team1 && winner.id === m.team1.id)}
	{@const t2Win = !!(winner && m.team2 && winner.id === m.team2.id)}
	{@const live = m.status === 'in_progress'}
	<div
		class="relative border-2 {live ? 'border-accent shadow-[0_0_0_1px_#dc2626]' : 'border-black'} {isLight ? 'bg-white text-black' : 'bg-neutral-950/95 text-white'} {isFinal ? 'min-w-[230px]' : 'min-w-[200px]'} flex flex-col justify-center overflow-hidden"
		style="height:{CARD_H}px;"
	>
		<div class="flex items-center gap-2 px-2.5 h-1/2 border-b {isLight ? 'border-black/15' : 'border-white/15'} {t1Win ? 'font-black' : t2Win ? 'opacity-40 font-medium' : 'font-bold'}">
			<span class="w-5 text-[10px] tabular-nums {isLight ? 'text-neutral-400' : 'text-white/40'} shrink-0">{m.team1?.seed != null ? `#${m.team1.seed}` : ''}</span>
			{#if logoUrlOf(m.team1)}
				<img src={logoUrlOf(m.team1)} alt="" class="w-4 h-4 object-contain shrink-0 bg-white" />
			{:else if logoEmojiOf(m.team1)}
				<span class="text-xs leading-none shrink-0" aria-hidden="true">{logoEmojiOf(m.team1)}</span>
			{/if}
			<span class="flex-1 min-w-0 truncate text-xs">{m.team1 ? m.team1.name : 'TBD'}</span>
			<span class="text-sm font-black tabular-nums shrink-0 {live ? 'text-accent' : ''}">{m.team1_score ?? 0}</span>
		</div>
		<div class="flex items-center gap-2 px-2.5 h-1/2 {t2Win ? 'font-black' : t1Win ? 'opacity-40 font-medium' : 'font-bold'}">
			<span class="w-5 text-[10px] tabular-nums {isLight ? 'text-neutral-400' : 'text-white/40'} shrink-0">{m.team2?.seed != null ? `#${m.team2.seed}` : ''}</span>
			{#if logoUrlOf(m.team2)}
				<img src={logoUrlOf(m.team2)} alt="" class="w-4 h-4 object-contain shrink-0 bg-white" />
			{:else if logoEmojiOf(m.team2)}
				<span class="text-xs leading-none shrink-0" aria-hidden="true">{logoEmojiOf(m.team2)}</span>
			{/if}
			<span class="flex-1 min-w-0 truncate text-xs">{m.team2 ? m.team2.name : 'TBD'}</span>
			<span class="text-sm font-black tabular-nums shrink-0 {live ? 'text-accent' : ''}">{m.team2_score ?? 0}</span>
		</div>
	</div>
{/snippet}

{#snippet connector(pitch: number)}
	{@const half = COL_GAP / 2}
	{@const lineCol = isLight ? 'bg-black' : 'bg-white/60'}
	<div class="absolute pointer-events-none" style="top:50%; left:100%; width:{COL_GAP}px; height:{pitch}px;">
		<div class="absolute {lineCol}" style="top:0; left:0; width:{half}px; height:1px;"></div>
		<div class="absolute {lineCol}" style="bottom:0; left:0; width:{half}px; height:1px;"></div>
		<div class="absolute {lineCol}" style="top:0; left:{half}px; width:1px; height:100%;"></div>
		<div class="absolute {lineCol}" style="top:50%; left:{half}px; width:{half}px; height:1px;"></div>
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

	{#if loading && stages.length === 0}
		<div class="text-xs font-black uppercase tracking-widest {isLight ? 'text-neutral-500' : 'text-white/70'}">LOADING BRACKET…</div>
	{:else if stages.length === 0}
		<div class="inline-block px-4 py-3 border-2 border-black {isLight ? 'bg-white text-black' : 'bg-neutral-950/90 text-white'} text-sm font-black">
			暂无赛程数据
		</div>
	{:else}
		<div class="flex gap-10 flex-nowrap items-start" style="zoom: {scale}">
			{#each stages as rawStage}
				{@const stage = normalizedStage(rawStage)}
				{@const rounds = (stage.rounds ?? []).filter((r: any) => (r.matches ?? []).length > 0)}
				{@const isElim = stage.type !== 'swiss' && stage.type !== 'round_robin'}
				<div class="flex flex-col shrink-0">
					{#if stages.length > 1}
						<div class="mb-3 inline-flex items-center gap-2 px-2.5 py-1 bg-black text-white text-xs font-black w-fit">
							<span class="w-1.5 h-1.5 {stage.type === 'losers_bracket' || stage.type === 'grand_final' ? 'bg-accent' : 'bg-white'}" aria-hidden="true"></span>
							{stage.name}
						</div>
					{/if}
					{#if isElim}
						{@const n1 = rounds[0]?.matches.length ?? 1}
						{@const H = Math.max(n1, 1) * (CARD_H + GAP)}
						<div class="flex" style="gap:{COL_GAP}px;">
							{#each rounds as round, ri}
								{@const n = round.matches.length}
								{@const pitch = H / Math.max(n, 1)}
								{@const isLast = ri === rounds.length - 1}
								{@const halvesNext = !isLast && rounds[ri + 1].matches.length * 2 === n}
								<div class="shrink-0">
									<div class="text-[10px] font-black uppercase tracking-widest mb-2 px-2 py-0.5 w-fit {isLight ? 'bg-black text-white' : 'bg-neutral-900/90 text-white/80 border border-white/20'}">
										{roundLabel(round.round, rounds.length)}
									</div>
									<div class="flex flex-col justify-around" style="height:{H}px;">
										{#each sortRound(round.matches) as m, mi}
											{@const finalThis = isLast && (n === 1 || (m.position ?? mi) === 0)}
											<div class="relative">
												{@render overlayMatchCard(m, finalThis)}
												{#if halvesNext && mi % 2 === 0 && mi + 1 < n}
													{@render connector(pitch)}
												{/if}
											</div>
										{/each}
									</div>
								</div>
							{/each}
						</div>
					{:else}
						<div class="flex gap-6">
							{#each rounds as round}
								<div class="flex flex-col gap-3 shrink-0">
									<div class="text-[10px] font-black uppercase tracking-widest px-2 py-0.5 w-fit {isLight ? 'bg-black text-white' : 'bg-neutral-900/90 text-white/80 border border-white/20'}">
										第 {round.round} 轮
									</div>
									{#each sortRound(round.matches) as m}
										{@render overlayMatchCard(m, false)}
									{/each}
								</div>
							{/each}
						</div>
					{/if}
				</div>
			{/each}
		</div>
	{/if}
</div>
