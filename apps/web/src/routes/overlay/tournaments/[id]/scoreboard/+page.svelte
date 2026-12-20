<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { Trophy } from 'lucide-svelte';

	const tournamentId = $derived(page.params.id ?? '');
	const pinnedMatchId = $derived(page.url.searchParams.get('matchId') ?? '');
	const theme = $derived((page.url.searchParams.get('theme') ?? 'transparent') as 'transparent' | 'dark' | 'light');
	const showSponsor = $derived(page.url.searchParams.get('sponsor') !== '0');

	let tournament = $state<any>(null);
	let matches = $state<any[]>([]);
	let loading = $state(true);
	let brokenLogos = $state<Record<string, boolean>>({});

	function markLogoBroken(url: string | null | undefined) {
		if (!url || brokenLogos[url]) return;
		brokenLogos = { ...brokenLogos, [url]: true };
	}

	async function fetchSnapshot() {
		if (!tournamentId) return;
		try {
			const [tRes, mRes] = await Promise.all([
				fetch(`/api/v1/tournaments/${tournamentId}`),
				fetch(`/api/v1/tournaments/${tournamentId}/matches`),
			]);
			if (tRes.ok) tournament = await tRes.json();
			if (mRes.ok) {
				const data = await mRes.json();
				matches = Array.isArray(data) ? data : [];
			}
		} catch {
			// OBS 轮询期间静默重试，避免闪烁报错
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		fetchSnapshot();
		const timer = setInterval(fetchSnapshot, 3000);
		return () => clearInterval(timer);
	});

	const activeMatch = $derived.by(() => {
		if (matches.length === 0) return null;
		if (pinnedMatchId) {
			const found = matches.find((m) => m.id === pinnedMatchId);
			if (found) return found;
		}
		const live = matches.find((m) => m.status === 'in_progress');
		if (live) return live;
		const ready = matches.find((m) => m.status === 'pending' && m.team1?.id && m.team2?.id);
		if (ready) return ready;
		const completed = [...matches].reverse().find((m) => m.status === 'completed' || m.status === 'walkthrough');
		if (completed) return completed;
		return matches[0] ?? null;
	});

	const isLive = $derived(activeMatch?.status === 'in_progress');
	const isDone = $derived(activeMatch?.status === 'completed' || activeMatch?.status === 'walkthrough');
	const t1Score = $derived(Number(activeMatch?.team1_score ?? 0));
	const t2Score = $derived(Number(activeMatch?.team2_score ?? 0));
	const t1Leading = $derived(
		!!activeMatch &&
			((activeMatch.winner_id && activeMatch.winner_id === activeMatch.team1?.id) ||
				(t1Score > t2Score))
	);
	const t2Leading = $derived(
		!!activeMatch &&
			((activeMatch.winner_id && activeMatch.winner_id === activeMatch.team2?.id) ||
				(t2Score > t1Score))
	);

	const boCount = $derived(Math.max(1, Number(tournament?.boCount ?? tournament?.bo_count ?? 3)));
	const winsNeeded = $derived(Math.ceil(boCount / 2));
	const winSlots = $derived(Array.from({ length: winsNeeded }, (_, i) => i));

	const validSponsors = $derived(
		(tournament?.sponsors ?? [])
			.map((s: any) => ({
				name: String(s?.name ?? '').trim(),
				logoUrl: String(s?.logoUrl ?? s?.logo_url ?? '').trim(),
			}))
			.filter((s: { name: string; logoUrl: string }) => s.name.length > 0)
	);

	const stageMaxRound = $derived.by(() => {
		const map = new Map<string, number>();
		for (const m of matches) {
			const sid = m.stage_id ?? m.stageId ?? '';
			const r = Number(m.round ?? 1);
			if (r > (map.get(sid) ?? 0)) map.set(sid, r);
		}
		return map;
	});

	function roundTag(m: any): string {
		if (!m) return '';
		if (m.group_label) return `${m.group_label} · R${m.round ?? 1}`;
		const sid = m.stage_id ?? m.stageId ?? '';
		const maxR = stageMaxRound.get(sid) ?? Number(m.round ?? 1);
		const r = Number(m.round ?? 1);
		const st = m.stage_type ?? '';
		if (st === 'grand_final') return '总决赛';
		if (st === 'swiss') return `瑞士轮 R${r}`;
		if (st === 'round_robin') return `循环赛 R${r}`;
		const prefix = st === 'losers_bracket' ? '败者组' : st === 'winners_bracket' && tournament?.format !== 'single_elim' ? '胜者组' : '';
		if (r >= maxR) return prefix ? `${prefix}决赛` : '决赛';
		if (maxR - r === 1) return prefix ? `${prefix}半决赛` : '半决赛';
		if (maxR - r === 2) return prefix ? `${prefix} 1/4 决赛` : '1/4 决赛';
		return prefix ? `${prefix} R${r}` : `R${r}`;
	}

	const bgClass = $derived(
		theme === 'dark' ? 'bg-neutral-950 min-h-screen' : theme === 'light' ? 'bg-white min-h-screen' : 'bg-transparent'
	);
	const isLight = $derived(theme === 'light');
	const showPartnerBar = $derived(showSponsor && validSponsors.length > 0);
</script>

<svelte:head>
	<title>{tournament?.name ? `${tournament.name} — 实时比分条` : 'OBS 实时比分条'} — Tournix</title>
</svelte:head>

{#snippet teamBadge(team: any)}
	{@const url = team?.logo_url ?? team?.logoUrl ?? ''}
	{@const emoji = team?.logo_emoji ?? team?.logoEmoji ?? ''}
	{#if url && !brokenLogos[url]}
		<img
			src={url}
			alt=""
			class="w-10 h-10 md:w-11 md:h-11 object-contain shrink-0 bg-white p-0.5 border border-black"
			onerror={() => markLogoBroken(url)}
		/>
	{:else if emoji}
		<span
			class="w-10 h-10 md:w-11 md:h-11 shrink-0 flex items-center justify-center border text-2xl leading-none {isLight ? 'bg-neutral-100 border-black/20' : 'bg-neutral-900 border-white/15'}"
			aria-hidden="true"
		>
			{emoji}
		</span>
	{:else if team?.name}
		<span
			class="w-10 h-10 md:w-11 md:h-11 shrink-0 flex items-center justify-center font-black text-base uppercase {isLight ? 'bg-black text-white' : 'bg-white text-black'}"
			aria-hidden="true"
		>
			{team.name.slice(0, 1)}
		</span>
	{:else}
		<span
			class="w-10 h-10 md:w-11 md:h-11 shrink-0 flex items-center justify-center font-black text-xs border {isLight ? 'border-black/20 text-neutral-400' : 'border-white/20 text-white/35'}"
			aria-hidden="true"
		>
			?
		</span>
	{/if}
{/snippet}

{#snippet partnerStrip()}
	<div
		class="flex items-center justify-between gap-4 px-4 py-2 border-x-2 border-b-2 border-black {isLight ? 'bg-neutral-100 text-black' : 'bg-black text-white'}"
	>
		<div class="flex items-center gap-3 min-w-0 flex-wrap">
			{#if showPartnerBar}
				<span class="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.16em] shrink-0 {isLight ? 'text-neutral-500' : 'text-white/55'}">
					<span class="w-1.5 h-1.5 bg-accent shrink-0" aria-hidden="true"></span>
					官方赞助
				</span>
				<span class="w-px h-3 {isLight ? 'bg-black/20' : 'bg-white/20'} shrink-0" aria-hidden="true"></span>
				<div class="flex items-center gap-3 flex-wrap min-w-0">
					{#each validSponsors as s, idx}
						{#if idx > 0}
							<span class="w-px h-3 {isLight ? 'bg-black/15' : 'bg-white/15'} shrink-0" aria-hidden="true"></span>
						{/if}
						<span class="inline-flex items-center gap-1.5 shrink-0">
							{#if s.logoUrl && !brokenLogos[s.logoUrl]}
								<img
									src={s.logoUrl}
									alt={s.name}
									class="h-4 max-w-[68px] object-contain bg-white px-1 py-0.5"
									onerror={() => markLogoBroken(s.logoUrl)}
								/>
							{:else}
								<span class="w-4 h-4 inline-flex items-center justify-center text-[9px] font-black shrink-0 {isLight ? 'bg-black text-white' : 'bg-white text-black'}">
									{s.name.slice(0, 1).toUpperCase()}
								</span>
							{/if}
							<span class="text-[11px] font-black tracking-tight {isLight ? 'text-black' : 'text-white'}">{s.name}</span>
						</span>
					{/each}
				</div>
			{:else}
				<span class="text-[10px] font-black uppercase tracking-[0.16em] {isLight ? 'text-neutral-400' : 'text-white/40'}">
					{tournament?.game || 'ESPORTS BROADCAST'}
				</span>
			{/if}
		</div>
		<span class="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] shrink-0 {isLight ? 'text-neutral-500' : 'text-white/60'}">
			<span class="w-1.5 h-1.5 bg-accent shrink-0" aria-hidden="true"></span>
			POWERED BY TOURNIX
		</span>
	</div>
{/snippet}

<div class="w-full {bgClass} flex flex-col items-center justify-center p-3 font-sans select-none">
	{#if loading && !tournament}
		<div class="w-full max-w-[1080px] border-2 border-black bg-neutral-950 text-white px-6 py-4 text-center text-xs font-black uppercase tracking-widest">
			TOURNIX · CONNECTING…
		</div>
	{:else if !activeMatch}
		<div class="w-full max-w-[1080px] shadow-[6px_6px_0_0_rgba(0,0,0,0.45)]">
			<div class="border-2 border-black {isLight ? 'bg-white text-black' : 'bg-neutral-950 text-white'} overflow-hidden">
				<div class="h-[3px] grid grid-cols-2">
					<div class="bg-accent"></div>
					<div class="{isLight ? 'bg-black' : 'bg-white'}"></div>
				</div>
				<div class="px-6 py-4 flex items-center justify-between gap-4">
					<span class="inline-flex items-center gap-2 font-black text-base tracking-tight">
						<Trophy size={18} class="text-accent shrink-0" aria-hidden="true" />
						{tournament?.name ?? 'Tournix'}
					</span>
					<span class="text-xs font-black uppercase tracking-widest {isLight ? 'text-neutral-500' : 'text-white/60'}">等待开赛 · STAND BY</span>
				</div>
			</div>
			{@render partnerStrip()}
		</div>
	{:else}
		<div class="w-full max-w-[1080px] shadow-[6px_6px_0_0_rgba(0,0,0,0.45)]">
			<!-- 顶部双向高光条 -->
			<div class="h-[3px] grid grid-cols-2 border-x-2 border-t-2 border-black">
				<div class="bg-accent"></div>
				<div class="{isLight ? 'bg-black' : 'bg-white'}"></div>
			</div>

			<!-- 主比分条 -->
			<div class="grid grid-cols-[1fr_auto_1fr] items-stretch border-2 border-black {isLight ? 'bg-white text-black' : 'bg-neutral-950 text-white'} overflow-hidden">
				<!-- Left Team -->
				<div class="flex items-center justify-between gap-3 pl-4 pr-0 min-w-0">
					<div class="flex items-center gap-3 min-w-0 py-3">
						{@render teamBadge(activeMatch.team1)}
						<div class="min-w-0">
							<div class="flex items-center gap-2 min-w-0">
								{#if activeMatch.team1?.seed != null}
									<span class="text-[11px] font-black tabular-nums px-1 py-0.5 leading-none shrink-0 {isLight ? 'bg-neutral-200 text-neutral-600' : 'bg-white/10 text-white/60'}">
										#{activeMatch.team1.seed}
									</span>
								{/if}
								<span class="font-black text-lg md:text-2xl tracking-tight truncate {activeMatch.team1 ? '' : isLight ? 'italic text-neutral-400' : 'italic text-white/40'}">
									{activeMatch.team1?.name ?? 'TBD'}
								</span>
							</div>
							{#if boCount > 1}
								<div class="flex items-center gap-1 mt-1.5" aria-label="胜场进度">
									{#each winSlots as slot}
										<span
											class="w-4 h-[5px] transition-colors {slot < t1Score
												? 'bg-accent'
												: isLight
													? 'border border-black/25 bg-transparent'
													: 'border border-white/25 bg-transparent'}"
										></span>
									{/each}
								</div>
							{/if}
						</div>
					</div>
					<div
						class="h-full min-w-[72px] px-4 flex items-center justify-center font-black text-3xl md:text-4xl tabular-nums shrink-0 border-l-2 border-black
							{isLive && t1Leading
							? 'bg-accent text-white'
							: t1Leading
								? isLight
									? 'bg-black text-white'
									: 'bg-white text-black'
								: isLight
									? 'bg-neutral-100 text-neutral-500'
									: 'bg-neutral-900 text-white/75'}"
					>
						{t1Score}
					</div>
				</div>

				<!-- Center Meta -->
				<div class="flex flex-col items-center justify-center px-5 py-2.5 border-x-2 border-black min-w-[180px] {isLight ? 'bg-neutral-100 text-black' : 'bg-black text-white'}">
					<div class="inline-flex items-center gap-1.5 px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.16em] {isLive ? 'bg-accent text-white' : isLight ? 'bg-black text-white' : 'bg-white/10 text-white/80'}">
						{#if isLive}
							<span class="w-1.5 h-1.5 rounded-full bg-white status-dot" aria-hidden="true"></span>
							<span>LIVE</span>
						{:else if isDone}
							<span>FINAL · 完赛</span>
						{:else}
							<span>UPCOMING</span>
						{/if}
					</div>
					<div class="text-xs font-black mt-1.5 max-w-[180px] truncate tracking-tight">{tournament?.name ?? 'TOURNIX'}</div>
					<div class="text-[10px] font-bold {isLight ? 'text-neutral-500' : 'text-white/55'} tabular-nums mt-0.5">
						BO{boCount} · {roundTag(activeMatch)}
					</div>
				</div>

				<!-- Right Team -->
				<div class="flex items-center justify-between gap-3 pr-4 pl-0 min-w-0">
					<div
						class="h-full min-w-[72px] px-4 flex items-center justify-center font-black text-3xl md:text-4xl tabular-nums shrink-0 border-r-2 border-black
							{isLive && t2Leading
							? 'bg-accent text-white'
							: t2Leading
								? isLight
									? 'bg-black text-white'
									: 'bg-white text-black'
								: isLight
									? 'bg-neutral-100 text-neutral-500'
									: 'bg-neutral-900 text-white/75'}"
					>
						{t2Score}
					</div>
					<div class="flex items-center justify-end gap-3 min-w-0 py-3">
						<div class="min-w-0 flex flex-col items-end">
							<div class="flex items-center justify-end gap-2 min-w-0 max-w-full">
								<span class="font-black text-lg md:text-2xl tracking-tight truncate text-right {activeMatch.team2 ? '' : isLight ? 'italic text-neutral-400' : 'italic text-white/40'}">
									{activeMatch.team2?.name ?? 'TBD'}
								</span>
								{#if activeMatch.team2?.seed != null}
									<span class="text-[11px] font-black tabular-nums px-1 py-0.5 leading-none shrink-0 {isLight ? 'bg-neutral-200 text-neutral-600' : 'bg-white/10 text-white/60'}">
										#{activeMatch.team2.seed}
									</span>
								{/if}
							</div>
							{#if boCount > 1}
								<div class="flex items-center justify-end gap-1 mt-1.5" aria-label="胜场进度">
									{#each winSlots as slot}
										<span
											class="w-4 h-[5px] transition-colors {slot < t2Score
												? 'bg-accent'
												: isLight
													? 'border border-black/25 bg-transparent'
													: 'border border-white/25 bg-transparent'}"
										></span>
									{/each}
								</div>
							{/if}
						</div>
						{@render teamBadge(activeMatch.team2)}
					</div>
				</div>
			</div>

			<!-- 一体化实心底部赞助商与品牌栏 -->
			{@render partnerStrip()}
		</div>
	{/if}
</div>
