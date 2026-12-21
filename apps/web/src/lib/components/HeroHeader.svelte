<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		title: string;
		/** 保留 Props 兼容性（新版移除巨型英文水印） */
		en?: string;
		badge?: string;
		subtitle?: string;
		class?: string;
	}

	let { title, en: _en, badge, subtitle, class: klass = '' }: Props = $props();
</script>

<div class={cn('arena-surface rounded-2xl text-white px-6 py-7 md:px-8 md:py-8 mb-6 border border-white/10 shadow-md', klass)}>
	{#if badge}
		<div class="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/10 px-3 py-1 mb-3">
			<span class="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" aria-hidden="true"></span>
			<span class="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">{badge}</span>
		</div>
	{/if}
	<h1 class="font-bold text-2xl md:text-3xl tracking-tight text-white">{title}</h1>
	{#if subtitle}
		<p class="text-sm text-zinc-400 mt-1.5 max-w-2xl">{subtitle}</p>
	{/if}
</div>
