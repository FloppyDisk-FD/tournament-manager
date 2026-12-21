<script lang="ts">
	import { cn } from '$lib/utils';
	import { FORMAT_MAP, TOURNAMENT_STATUS_MAP } from '$lib/constants/tournament';
	import { ArrowRight, Trophy, Users } from 'lucide-svelte';

	interface Props {
		tournament: any;
		variant?: 'home' | 'discover';
		delay?: number;
		class?: string;
	}

	let { tournament: t, variant: _variant = 'home', delay = 0, class: klass = '' }: Props = $props();

	const coverUrl = $derived(t.coverImage ?? t.cover_image ?? null);
	let imgFailed = $state(false);
	$effect(() => {
		coverUrl;
		imgFailed = false;
	});
	const fee = $derived((t.entryFee ?? 0) > 0 ? `¥${t.entryFee}` : null);
	const formatLabel = $derived(FORMAT_MAP[t.format] ?? t.format ?? '');
	const statusVariant = $derived(
		TOURNAMENT_STATUS_MAP[t.status ?? ''] ?? {
			label: t.status ?? '',
			variant: 'bg-zinc-100 text-zinc-700 ring-1 ring-inset ring-zinc-500/20',
		},
	);
	const isLive = $derived(t.status === 'ongoing');
	const isOpen = $derived(t.status === 'draft');
</script>

<a
	href="/tournaments/{t.id}"
	class={cn(
		'group rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-xs flex flex-col transition-all duration-200 hover:shadow-md hover:border-zinc-300 hover:-translate-y-0.5 animate-enter',
		klass
	)}
	style={delay ? `animation-delay:${Math.min(delay, 280)}ms` : undefined}
>
	<div class="relative aspect-[16/9] overflow-hidden bg-zinc-950">
		{#if coverUrl && !imgFailed}
			<img
				src={coverUrl}
				alt={t.name}
				loading="lazy"
				onerror={() => (imgFailed = true)}
				class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
			/>
			<div class="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/15" aria-hidden="true"></div>
		{:else}
			<div class="arena-surface relative w-full h-full flex flex-col items-center justify-center p-4">
				<div class="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center mb-2">
					<Trophy size={22} class="text-white/55" aria-hidden="true" />
				</div>
				{#if formatLabel}
					<span class="text-[11px] font-medium tracking-wide text-zinc-400">{formatLabel}</span>
				{/if}
			</div>
		{/if}

		<div class="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
			<span class="inline-flex items-center gap-1.5 rounded-full bg-white/95 backdrop-blur-sm px-2.5 py-0.5 text-[11px] font-semibold shadow-sm {statusVariant.variant}">
				{#if isLive}
					<span class="w-1.5 h-1.5 rounded-full bg-red-600 status-dot" aria-hidden="true"></span>
				{:else if isOpen}
					<span class="w-1.5 h-1.5 rounded-full bg-emerald-600" aria-hidden="true"></span>
				{/if}
				{statusVariant.label}
			</span>
			{#if fee}
				<span class="rounded-full bg-zinc-950/85 backdrop-blur-sm text-white px-2.5 py-0.5 text-[11px] font-semibold tabular-nums border border-white/15">
					{fee}
				</span>
			{/if}
		</div>
	</div>

	<div class="p-4 md:p-5 flex-1 flex flex-col">
		<div class="flex items-center gap-2 text-xs text-zinc-500 font-medium mb-1.5">
			<span class="truncate">{t.game || '综合电竞'}</span>
			{#if formatLabel}
				<span class="text-zinc-300" aria-hidden="true">•</span>
				<span class="shrink-0">{formatLabel}</span>
			{/if}
		</div>
		<h3 class="font-bold text-base md:text-lg tracking-tight text-zinc-950 line-clamp-1 group-hover:text-red-600 transition-colors duration-150">
			{t.name}
		</h3>
		<div class="mt-auto pt-4 flex items-center justify-between border-t border-zinc-100 text-xs text-zinc-500 font-medium">
			<span class="inline-flex items-center gap-1.5 tabular-nums">
				<Users size={13} class="text-zinc-400 shrink-0" aria-hidden="true" />
				{t.maxTeams ?? '—'} 队规模
			</span>
			<span class="inline-flex items-center gap-1 text-zinc-900 font-semibold group-hover:text-red-600 transition-colors duration-150">
				查看详情
				<ArrowRight size={13} class="shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
			</span>
		</div>
	</div>
</a>
