<script lang="ts">
	interface Props {
		title: string;
		/** 右侧小号等宽索引标识（替换原巨型滑入水印） */
		watermark?: string;
		badge?: number;
		meta?: string;
		right?: import('svelte').Snippet;
	}

	let { title, watermark: _watermark = '', badge, meta, right }: Props = $props();
</script>

<div class="flex items-center justify-between gap-3 px-4 py-3 bg-neutral-50 border-b border-black">
	<div class="flex items-center gap-2.5 min-w-0">
		<span class="inline-block w-[3px] h-4 bg-accent shrink-0" aria-hidden="true"></span>
		<span class="font-bold text-sm tracking-tight text-black truncate">{title}</span>
		{#if badge && badge > 0}
			<span class="text-[11px] font-mono font-semibold bg-accent text-white px-1.5 py-0.5 leading-none tabular-nums shrink-0">{badge}</span>
		{/if}
		{#if meta}
			<span class="text-xs font-mono text-neutral-500 tabular-nums shrink-0">{meta}</span>
		{/if}
	</div>
	{#if right}
		<div class="flex items-center gap-3 shrink-0">
			{@render right()}
		</div>
	{/if}
</div>
