<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		class?: string;
		children?: import('svelte').Snippet;
		[key: string]: unknown;
	}

	let { class: klass = '', children, ...rest }: Props = $props();
</script>

<label class={cn('block text-xs font-semibold text-neutral-700 mb-1.5 tracking-wide', klass)} {...rest}>
	{@render children?.()}
</label>
