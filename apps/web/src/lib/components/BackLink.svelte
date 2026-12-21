<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		href?: string;
		class?: string;
		children?: import('svelte').Snippet;
		[key: string]: unknown;
	}

	let { href, class: klass = '', children, ...rest }: Props = $props();

	const cls = $derived(
		cn(
			'inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-neutral-600 hover:text-black transition-colors duration-150',
			klass,
		)
	);
</script>

{#if href}
	<a {href} class={cls} {...rest}>
		{#if children}
			{@render children()}
		{:else}
			← 返回
		{/if}
	</a>
{:else}
	<button type="button" class={cls} {...rest}>
		{#if children}
			{@render children()}
		{:else}
			← 返回
		{/if}
	</button>
{/if}
