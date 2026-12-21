<script lang="ts">
	import { FileText, ArrowRight, Users, Swords, CircleDot } from 'lucide-svelte';
	import BackLink from '$lib/components/BackLink.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import { renderMarkdown } from '$lib/utils/markdown';
	import { FORMAT_MAP, TOURNAMENT_STATUS_MAP } from '$lib/constants/tournament';

	let { data } = $props();

	const t = $derived(data.tournament);
	const rulesHtml = $derived(renderMarkdown(t?.rules ?? ''));

	const statItems = $derived(
		t
			? [
					{ icon: Swords, label: '赛制', value: FORMAT_MAP[t.format] ?? t.format },
					{ icon: Users, label: '队伍规模', value: `${t.teamSize ?? '-'} 人` },
					{ icon: CircleDot, label: '局数', value: `BO${t.boCount ?? 1}` },
					{ icon: FileText, label: '状态', value: TOURNAMENT_STATUS_MAP[t.status]?.label ?? t.status },
				]
			: [],
	);

	function fmtDate(d: string | null | undefined): string {
		if (!d) return '';
		try {
			return new Date(d).toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
		} catch {
			return '';
		}
	}
</script>

<svelte:head>
	<title>{t?.name ?? '赛事'} — 赛事规则</title>
</svelte:head>

<div class="max-w-4xl mx-auto px-4 md:px-8 py-8">
	<div class="mb-6 flex items-center justify-between gap-4">
		<BackLink href="/tournaments/{t?.id}">返回赛事详情</BackLink>
		{#if t}
			<a
				href="/tournaments/{t.id}"
				class="inline-flex items-center gap-1.5 text-sm font-bold border border-zinc-200 px-3 py-1.5 bg-white hover:bg-zinc-950 hover:text-white transition-colors duration-150"
			>
				查看赛事
				<ArrowRight size={14} class="shrink-0" aria-hidden="true" />
			</a>
		{/if}
	</div>

	{#if t}
		<div class="arena-surface rounded-2xl text-white px-6 py-7 mb-6 border border-white/10 shadow-md">
			<div class="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/10 px-3 py-1 mb-3">
				<span class="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" aria-hidden="true"></span>
				<span class="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">Tournament Rules</span>
			</div>
			<h1 class="font-bold text-2xl md:text-3xl tracking-tight text-white">{t.name}</h1>
			<p class="text-sm text-zinc-400 mt-1.5">{FORMAT_MAP[t.format] ?? t.format}{t.startDate ? ` · ${fmtDate(t.startDate)}` : ''}</p>
		</div>

		<div class="rounded-xl border border-zinc-200 bg-white shadow-xs overflow-hidden">
			<div class="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 bg-zinc-50/70">
				<div class="flex items-center gap-2.5">
					<span class="w-1 h-4 rounded-full bg-red-600 shrink-0" aria-hidden="true"></span>
					<span class="font-semibold text-sm text-zinc-950">赛事规则</span>
				</div>
				<span class="text-xs font-medium text-zinc-400">官方发布</span>
			</div>
			{#if rulesHtml}
				<div class="p-5 md:p-6 rules-markdown">{@html rulesHtml}</div>
			{:else}
				<div class="p-6">
					<EmptyState icon={FileText} title="主办方暂未发布赛事规则" description="规则发布后将在此展示赛制说明、奖品与联系方式" />
				</div>
			{/if}
		</div>
	{:else}
		<EmptyState title="赛事不存在或已删除" description="请返回赛事列表查看其他赛事" />
	{/if}
</div>
