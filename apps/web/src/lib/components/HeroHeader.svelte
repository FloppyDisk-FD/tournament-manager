<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		title: string;
		en?: string;
		badge?: string;
		subtitle?: string;
		meta?: string;
		class?: string;
	}

	let { title, en: _en, badge: _badge, subtitle, meta, class: klass = '' }: Props = $props();
</script>

<div class={cn('bg-white border-t-4 border-t-black border-x border-b border-neutral-300 px-6 py-5 md:px-8 md:py-6 mb-6', klass)}>
	<div class="flex items-center justify-between gap-4">
		<div class="min-w-0">
			<h1 class="font-black text-2xl md:text-3xl tracking-[-0.03em] text-black leading-tight">{title}</h1>
			{#if subtitle}
				<p class="text-sm text-neutral-500 mt-1.5">{subtitle}</p>
			{/if}
		</div>
		{#if meta}
			<span class="font-mono text-xs text-neutral-500 border border-neutral-300 px-2 py-0.5 tabular-nums shrink-0">
				{meta}
			</span>
		{/if}
	</div>
</div>
