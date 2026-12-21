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

<div class={cn('flex items-start sm:items-center justify-between mb-6 flex-wrap gap-3', klass)}>
	<div>
		{#if en}
			<span class="inline-block text-[11px] font-semibold uppercase tracking-wider text-red-600 mb-1">{en}</span>
		{/if}
		<h1 class="font-bold text-2xl md:text-3xl tracking-tight text-zinc-950">{title}</h1>
		{#if subtitle}
			<p class="text-sm text-zinc-500 mt-1">{subtitle}</p>
		{/if}
	</div>
	{#if children}
		<div class="flex items-center gap-2.5 flex-wrap">
			{@render children()}
		</div>
	{/if}
</div>
