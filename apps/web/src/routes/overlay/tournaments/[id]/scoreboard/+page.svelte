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
		const ready = matches.find((m) => m.status === 'pending' && m.team1 && m.team2);
		if (ready) return ready;
		const completed = [...matches].reverse().find((m) => m.status === 'completed');
		if (completed) return completed;
		return matches[0] ?? null;
	});

	const isLive = $derived(activeMatch?.status === 'in_progress');
	const isDone = $derived(activeMatch?.status === 'completed');
	const sponsorText = $derived(
		(tournament?.sponsors ?? [])
			.map((s: any) => s?.name)
			.filter(Boolean)
			.join(' · ')
	);

	function roundTag(m: any): string {
		if (!m) return '';
		if (m.group_label) return `${m.group_label} · R${m.round ?? 1}`;
		if (m.stage_name) return `${m.stage_name} · R${m.round ?? 1}`;
		return `R${m.round ?? 1}`;
	}

	const bgClass = $derived(
		theme === 'dark' ? 'bg-neutral-950 min-h-screen' : theme === 'light' ? 'bg-white min-h-screen' : 'bg-transparent'
	);
	const isLight = $derived(theme === 'light');
</script>

<svelte:head>
	<title>{tournament?.name ? `${tournament.name} — 实时比分条` : 'OBS 实时比分条'} — Tournix</title>
</svelte:head>

<div class="w-full {bgClass} flex flex-col items-center justify-center p-3 font-sans select-none">
	{#if loading && !tournament}
		<div class="w-full max-w-[1040px] border-2 border-black bg-neutral-950/90 text-white px-6 py-4 text-center text-xs font-black uppercase tracking-widest">
			TOURNIX · CONNECTING…
		</div>
	{:else if !activeMatch}
		<div class="w-full max-w-[1040px] border-2 border-black {isLight ? 'bg-white text-black' : 'bg-neutral-950/95 text-white'} px-6 py-4 flex items-center justify-between gap-4 shadow-[6px_6px_0_0_#dc2626]">
			<span class="inline-flex items-center gap-2 font-black text-sm tracking-tight">
				<Trophy size={16} class="text-accent shrink-0" aria-hidden="true" />
				{tournament?.name ?? 'Tournix'}
			</span>
			<span class="text-xs font-black uppercase tracking-widest {isLight ? 'text-neutral-500' : 'text-white/60'}">等待开赛 · STAND BY</span>
			<span class="text-[10px] font-black uppercase tracking-widest text-white/40">TOURNIX</span>
		</div>
	{:else}
		<div class="w-full max-w-[1040px]">
			<div class="grid grid-cols-[1fr_auto_1fr] items-stretch border-2 border-black {isLight ? 'bg-white text-black' : 'bg-neutral-950/95 text-white'} shadow-[6px_6px_0_0_#000] overflow-hidden">
				<!-- Left Team -->
				<div class="flex items-center justify-between gap-3 pl-4 pr-0 min-w-0">
					<div class="flex items-center gap-2.5 min-w-0 py-3">
						{#if activeMatch.team1?.seed != null}
							<span class="text-[11px] font-black tabular-nums {isLight ? 'text-neutral-400' : 'text-white/45'} shrink-0">#{activeMatch.team1.seed}</span>
						{/if}
						{#if activeMatch.team1?.logo_url}
							<img src={activeMatch.team1.logo_url} alt="" class="w-8 h-8 object-contain shrink-0 bg-white p-0.5 border border-black" />
						{:else if activeMatch.team1?.logo_emoji}
							<span class="text-2xl leading-none shrink-0" aria-hidden="true">{activeMatch.team1.logo_emoji}</span>
						{/if}
						<span class="font-black text-lg md:text-2xl tracking-tight truncate">
							{activeMatch.team1?.name ?? 'TBD'}
						</span>
					</div>
					<div class="h-full min-w-[68px] px-4 flex items-center justify-center font-black text-3xl md:text-4xl tabular-nums shrink-0 {isLive ? 'bg-accent text-white' : isLight ? 'bg-black text-white' : 'bg-white text-black'}">
						{activeMatch.team1_score ?? 0}
					</div>
				</div>

				<!-- Center Meta -->
				<div class="flex flex-col items-center justify-center px-4 md:px-6 py-2 border-x-2 border-black min-w-[150px] {isLight ? 'bg-neutral-100 text-black' : 'bg-black text-white'}">
					<div class="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em]">
						{#if isLive}
							<span class="w-2 h-2 rounded-full bg-accent status-dot" aria-hidden="true"></span>
							<span class="text-accent">LIVE</span>
						{:else if isDone}
							<span class="{isLight ? 'text-neutral-500' : 'text-white/60'}">FINAL</span>
						{:else}
							<span class="{isLight ? 'text-neutral-500' : 'text-white/60'}">UPCOMING</span>
						{/if}
					</div>
					<div class="text-[11px] font-black mt-0.5 max-w-[170px] truncate">{tournament?.name ?? 'TOURNIX'}</div>
					<div class="text-[10px] font-bold {isLight ? 'text-neutral-500' : 'text-white/50'} tabular-nums mt-0.5">
						BO{tournament?.boCount ?? 3} · {roundTag(activeMatch)}
					</div>
				</div>

				<!-- Right Team -->
				<div class="flex items-center justify-between gap-3 pr-4 pl-0 min-w-0">
					<div class="h-full min-w-[68px] px-4 flex items-center justify-center font-black text-3xl md:text-4xl tabular-nums shrink-0 {isLive ? 'bg-accent text-white' : isLight ? 'bg-black text-white' : 'bg-white text-black'}">
						{activeMatch.team2_score ?? 0}
					</div>
					<div class="flex items-center justify-end gap-2.5 min-w-0 py-3">
						<span class="font-black text-lg md:text-2xl tracking-tight truncate text-right">
							{activeMatch.team2?.name ?? 'TBD'}
						</span>
						{#if activeMatch.team2?.logo_emoji && !activeMatch.team2?.logo_url}
							<span class="text-2xl leading-none shrink-0" aria-hidden="true">{activeMatch.team2.logo_emoji}</span>
						{:else if activeMatch.team2?.logo_url}
							<img src={activeMatch.team2.logo_url} alt="" class="w-8 h-8 object-contain shrink-0 bg-white p-0.5 border border-black" />
						{/if}
						{#if activeMatch.team2?.seed != null}
							<span class="text-[11px] font-black tabular-nums {isLight ? 'text-neutral-400' : 'text-white/45'} shrink-0">#{activeMatch.team2.seed}</span>
						{/if}
					</div>
				</div>
			</div>

			<!-- Bottom Meta Strip -->
			<div class="flex items-center justify-between px-2 pt-1.5 text-[10px] font-black uppercase tracking-widest">
				<span class="{isLight ? 'text-neutral-500' : 'text-white/75 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]'} truncate max-w-[70%]">
					{#if showSponsor && sponsorText}
						PARTNERS: {sponsorText}
					{/if}
				</span>
				<span class="inline-flex items-center gap-1.5 px-2 py-0.5 bg-black text-white border border-black shrink-0">
					<span class="w-1.5 h-1.5 bg-accent" aria-hidden="true"></span>
					POWERED BY TOURNIX
				</span>
			</div>
		</div>
	{/if}
</div>
