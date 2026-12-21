<script lang="ts">
	import { cn } from '$lib/utils';
	import { FORMAT_MAP, TOURNAMENT_STATUS_MAP } from '$lib/constants/tournament';
	import { ArrowRight, Users } from 'lucide-svelte';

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
			variant: 'bg-neutral-100 text-neutral-700 border border-neutral-300',
		},
	);
	const isLive = $derived(t.status === 'ongoing');
</script>

<a
	href="/tournaments/{t.id}"
	class={cn(
		'group relative flex flex-col border border-neutral-300 bg-white transition-colors duration-150 hover:border-black animate-enter',
		klass
	)}
	style={delay ? `animation-delay:${Math.min(delay, 280)}ms` : undefined}
>
	<!-- 悬停顶部 2px 信号红标尺 -->
	<span class="absolute top-0 left-0 right-0 h-[2px] bg-accent scale-x-0 origin-left transition-transform duration-200 group-hover:scale-x-100 z-10" aria-hidden="true"></span>

	<div class="relative aspect-[16/9] overflow-hidden border-b border-neutral-200 bg-neutral-950">
		{#if coverUrl && !imgFailed}
			<img
				src={coverUrl}
				alt={t.name}
				loading="lazy"
				onerror={() => (imgFailed = true)}
				class="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
			/>
		{:else}
			<div
				class="relative w-full h-full flex flex-col items-center justify-center bg-neutral-950 text-white px-4"
				style="background-image: linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px); background-size: 24px 24px;"
			>
				<span class="font-mono text-[11px] uppercase tracking-[0.2em] text-white/40 mb-1.5">
					{t.game || 'TOURNIX'}
				</span>
				<span class="font-bold text-sm tracking-[0.14em] uppercase text-white/85">
					{formatLabel || 'TOURNAMENT'}
				</span>
				{#if t.maxTeams}
					<span class="font-mono text-[11px] text-white/40 mt-2 tabular-nums">
						{t.maxTeams} TEAMS · BO{t.boCount ?? 3}
					</span>
				{/if}
			</div>
		{/if}
		<div class="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
			<span class="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-semibold tracking-wide {statusVariant.variant}">
				{#if isLive}
					<span class="w-1.5 h-1.5 rounded-full bg-white status-dot" aria-hidden="true"></span>
				{/if}
				{statusVariant.label}
			</span>
			{#if fee}
				<span class="font-mono text-[11px] font-semibold bg-white text-black border border-black px-2 py-0.5 tabular-nums">
					{fee}
				</span>
			{/if}
		</div>
	</div>

	<div class="p-4 md:p-5 flex-1 flex flex-col">
		<div class="flex items-center gap-2 font-mono text-[11px] text-neutral-500 uppercase tracking-[0.06em] mb-1.5">
			<span class="truncate">{t.game || 'ESPORTS'}</span>
			{#if formatLabel}
				<span class="text-neutral-300">/</span>
				<span class="shrink-0">{formatLabel}</span>
			{/if}
		</div>
		<h3 class="font-bold text-base md:text-lg tracking-[-0.02em] text-black line-clamp-1 group-hover:text-accent transition-colors duration-150">
			{t.name}
		</h3>
		<div class="mt-auto pt-4 flex items-center justify-between border-t border-neutral-200 text-xs text-neutral-500 font-medium">
			<span class="inline-flex items-center gap-1.5 font-mono tabular-nums">
				<Users size={12} class="text-neutral-400 shrink-0" aria-hidden="true" />
				{t.maxTeams ?? '—'} 队
			</span>
			<span class="inline-flex items-center gap-1 text-black font-semibold group-hover:text-accent transition-colors duration-150">
				详情
				<ArrowRight size={13} class="shrink-0 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true" />
			</span>
		</div>
	</div>
</a>
