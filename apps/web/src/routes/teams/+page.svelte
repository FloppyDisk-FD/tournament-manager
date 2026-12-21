<script lang="ts">
	import { Users, ArrowRight } from 'lucide-svelte';
	import HeroHeader from '$lib/components/HeroHeader.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';

	let { data } = $props();
	const teams: any[] = $derived(data.teams ?? []);
</script>

<svelte:head>
	<title>队伍库 — Tournix</title>
</svelte:head>

<div class="max-w-6xl mx-auto px-4 md:px-8 py-8 md:py-10 animate-enter">
	<HeroHeader title="队伍库" badge="Team Library" subtitle={`共收录 ${teams.length} 支注册战队`} class="mb-6" />

	{#if teams.length === 0}
		<EmptyState icon={Users} title="暂无队伍" description="队伍加入赛事后将在队伍库展示" />
	{:else}
		<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
			{#each teams as t (t.id)}
				<a
					href="/teams/{t.id}"
					class="group rounded-xl border border-zinc-200 bg-white p-4 shadow-xs hover:shadow-md hover:border-zinc-300 hover:-translate-y-0.5 transition-all duration-150 flex items-center gap-3.5"
				>
					{#if t.logoUrl}
						<img src={t.logoUrl} alt={t.name} width={48} height={48} class="w-12 h-12 rounded-xl object-contain border border-zinc-200 bg-zinc-50 p-1 shrink-0" />
					{:else if t.logoEmoji}
						<span class="w-12 h-12 rounded-xl flex items-center justify-center border border-zinc-200 bg-zinc-50 text-2xl shrink-0">{t.logoEmoji}</span>
					{:else}
						<span class="w-12 h-12 rounded-xl flex items-center justify-center bg-zinc-950 text-white text-sm font-bold shrink-0">{t.name?.slice(0, 1) ?? '?'}</span>
					{/if}
					<div class="min-w-0 flex-1">
						<div class="font-semibold text-zinc-950 tracking-tight truncate group-hover:text-red-600 transition-colors">{t.name}</div>
						<div class="text-xs font-medium text-zinc-500 mt-1 flex items-center gap-1.5">
							<Users size={12} class="text-zinc-400 shrink-0" aria-hidden="true" />
							<span>{t.playerCount} 名选手</span>
						</div>
					</div>
					<ArrowRight size={15} class="text-zinc-400 group-hover:text-red-600 group-hover:translate-x-0.5 transition-all shrink-0" aria-hidden="true" />
				</a>
			{/each}
		</div>
	{/if}
</div>
