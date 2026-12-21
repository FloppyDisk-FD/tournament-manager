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
		'border border-neutral-300 bg-white',
		hover && 'transition-colors duration-150 hover:border-black',
		klass
	)}
	{...rest}
>
	{@render children?.()}
</div>
