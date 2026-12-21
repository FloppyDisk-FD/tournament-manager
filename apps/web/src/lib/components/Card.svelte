<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		hover?: boolean;
		class?: string;
		children?: import('svelte').Snippet;
		[key: string]: unknown;
	}

	let { hover = false, class: klass = '', children, ...rest }: Props = $props();
</script>

<div
	class={cn(
		'rounded-xl border border-zinc-200 bg-white shadow-xs',
		hover && 'transition-all duration-150 hover:shadow-md hover:border-zinc-300 hover:-translate-y-0.5',
		klass
	)}
	{...rest}
>
	{@render children?.()}
</div>
