<script lang="ts">
	interface Props {
		title: string;
		/** 保留 Props 兼容性（新版移除巨型英文水印） */
		watermark?: string;
		badge?: number;
		meta?: string;
		right?: import('svelte').Snippet;
	}

	let { title, watermark: _watermark = '', badge, meta, right }: Props = $props();
</script>

<div class="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-200 bg-zinc-50/70">
	<div class="flex items-center gap-2.5 min-w-0">
		<span class="inline-block w-1 h-4 rounded-full bg-red-600 shrink-0" aria-hidden="true"></span>
		<span class="font-semibold text-sm md:text-base tracking-tight text-zinc-950 truncate">{title}</span>
		{#if badge && badge > 0}
			<span class="text-[11px] font-semibold bg-red-600 text-white rounded-full px-2 py-0.5 leading-none shrink-0 tabular-nums">{badge}</span>
		{/if}
		{#if meta}
			<span class="text-xs font-medium text-zinc-500 shrink-0 tabular-nums">{meta}</span>
		{/if}
	</div>
	{#if right}
		<div class="flex items-center gap-2.5 shrink-0">
			{@render right()}
		</div>
	{/if}
</div>
