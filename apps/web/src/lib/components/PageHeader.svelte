<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		title: string;
		subtitle?: string;
		en?: string;
		class?: string;
		children?: import('svelte').Snippet;
	}

	let { title, subtitle, en, class: klass = '', children }: Props = $props();
</script>

<div class={cn('flex items-end justify-between pb-4 border-b border-black mb-6 flex-wrap gap-3', klass)}>
	<div>
		{#if en}
			<div class="flex items-center gap-2 mb-1.5">
				<span class="w-1.5 h-1.5 bg-accent shrink-0" aria-hidden="true"></span>
				<span class="font-mono text-[11px] uppercase tracking-[0.14em] text-neutral-500">{en}</span>
			</div>
		{/if}
		<h1 class="font-black text-2xl md:text-3xl tracking-[-0.03em] text-black leading-none">{title}</h1>
		{#if subtitle}
			<p class="text-sm text-neutral-500 mt-1.5">{subtitle}</p>
		{/if}
	</div>
	{#if children}
		<div class="flex items-center gap-2.5 flex-wrap">
			{@render children()}
		</div>
	{/if}
</div>
