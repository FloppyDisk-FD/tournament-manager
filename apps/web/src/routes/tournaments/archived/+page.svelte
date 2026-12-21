<script lang="ts">
	import { ArrowRight, History, Trophy } from 'lucide-svelte';
	import BackLink from '$lib/components/BackLink.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import HeroHeader from '$lib/components/HeroHeader.svelte';
	import { FORMAT_MAP } from '$lib/constants/tournament';

	let { data } = $props();
	const tournaments = $derived(data.tournaments);

	function fmtDate(d: string | null | undefined): string {
		if (!d) return '—';
		try {
			return new Date(d).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
		} catch {
			return '—';
		}
	}
</script>

<svelte:head>
	<title>历史赛事 — Tournix</title>
</svelte:head>

<div class="max-w-5xl mx-auto px-4 md:px-8 py-8 md:py-10 animate-enter">
	<div class="mb-5">
		<BackLink href="/">← 返回首页</BackLink>
	</div>

	<HeroHeader title="历史赛事" en="Records" badge="Archive" subtitle="已结束赛事自动归档，可回溯查看赛程、比分与最终排名" />

	{#if tournaments.length === 0}
		<EmptyState icon={Trophy} title="暂无已结束赛事" description="赛事结束后会自动出现在这里" />
	{:else}
		<div class="border-t border-black divide-y divide-neutral-300 border-b border-b-neutral-300 bg-white">
			{#each tournaments as t, i (t.id)}
				<div class="group flex flex-col md:flex-row md:items-center gap-4 px-5 py-4 hover:bg-neutral-50 transition-colors duration-150">
					<div class="flex-1 min-w-0">
						<div class="flex items-center gap-2.5 mb-1 font-mono text-[11px] text-neutral-500">
							<span class="font-semibold text-neutral-400 tabular-nums shrink-0">#{String(tournaments.length - i).padStart(2, '0')}</span>
							<span class="shrink-0">{FORMAT_MAP[t.format] ?? t.format}</span>
							{#if (t.entryFee ?? 0) > 0}
								<span class="bg-neutral-100 border border-neutral-300 text-neutral-700 px-1.5 py-0.5 shrink-0 tabular-nums">¥{t.entryFee}</span>
							{/if}
							{#if t.game}
								<span class="truncate">{t.game}</span>
							{/if}
						</div>
						<h2 class="font-bold text-lg tracking-[-0.02em] text-black truncate">{t.name}</h2>
					</div>
					<div class="flex items-center gap-2.5 shrink-0">
						<span class="font-mono text-xs text-neutral-400 hidden sm:block mr-2 tabular-nums">{fmtDate(t.startDate ?? t.createdAt)}</span>
						<a
							href="/tournaments/{t.id}"
							class="inline-flex items-center gap-1 text-xs font-semibold text-black border border-neutral-300 px-3 py-1.5 bg-white hover:border-black transition-colors"
						>
							查看详情
						</a>
						<a
							href="/tournaments/{t.id}/review"
							class="inline-flex items-center gap-1.5 text-xs font-semibold bg-black text-white border border-black px-3 py-1.5 hover:bg-accent hover:border-accent transition-colors"
						>
							<History size={13} class="shrink-0" aria-hidden="true" />
							赛事回顾
							<ArrowRight size={13} class="shrink-0 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
						</a>
					</div>
				</div>
			{/each}
		</div>
	{/if}
</div>
