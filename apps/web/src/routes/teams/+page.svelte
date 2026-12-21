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
	<HeroHeader title="队伍库" en="Directory" badge="Team Library" subtitle={`共收录 ${teams.length} 支注册战队`} class="mb-6" />

	{#if teams.length === 0}
		<EmptyState icon={Users} title="暂无队伍" description="队伍加入赛事后将在队伍库展示" />
	{:else}
		<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
			{#each teams as t (t.id)}
				<a
					href="/teams/{t.id}"
					class="group border border-neutral-300 bg-white p-4 hover:border-black transition-colors duration-150 flex items-center gap-3.5"
				>
					{#if t.logoUrl}
						<img src={t.logoUrl} alt={t.name} width={48} height={48} class="w-12 h-12 object-contain border border-neutral-200 bg-neutral-50 p-1 shrink-0" />
					{:else if t.logoEmoji}
						<span class="w-12 h-12 flex items-center justify-center border border-neutral-200 bg-neutral-50 text-2xl shrink-0">{t.logoEmoji}</span>
					{:else}
						<span class="w-12 h-12 flex items-center justify-center bg-black text-white text-sm font-black shrink-0">{t.name?.slice(0, 1) ?? '?'}</span>
					{/if}
					<div class="min-w-0 flex-1">
						<div class="font-bold tracking-tight text-black truncate group-hover:text-accent transition-colors">{t.name}</div>
						<div class="font-mono text-xs text-neutral-500 mt-1 flex items-center gap-1.5 tabular-nums">
							<Users size={12} class="text-neutral-400 shrink-0" aria-hidden="true" />
							<span>{t.playerCount} 名选手</span>
						</div>
					</div>
					<ArrowRight size={14} class="text-neutral-400 group-hover:text-accent group-hover:translate-x-0.5 transition-all shrink-0" aria-hidden="true" />
				</a>
			{/each}
		</div>
	{/if}
</div>
