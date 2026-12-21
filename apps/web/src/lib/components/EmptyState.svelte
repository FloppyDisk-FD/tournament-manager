<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		icon?: any;
		title?: string;
		description?: string;
		class?: string;
		children?: import('svelte').Snippet;
	}

	let { icon: Icon, title, description, class: klass = '', children }: Props = $props();
</script>

<div class={cn('rounded-xl border border-dashed border-zinc-300 bg-white text-center py-14 px-6', klass)}>
	{#if Icon}
		<div class="mx-auto mb-3 w-12 h-12 rounded-xl bg-zinc-100 flex items-center justify-center">
			<Icon size={22} strokeWidth={1.75} class="text-zinc-400" aria-hidden="true" />
		</div>
	{/if}
	{#if title}
		<p class="text-sm text-zinc-800 font-semibold">{title}</p>
	{/if}
	{#if description}
		<p class="text-xs text-zinc-500 mt-1.5">{description}</p>
	{/if}
	{@render children?.()}
</div>
