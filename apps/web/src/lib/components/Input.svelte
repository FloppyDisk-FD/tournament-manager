<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		value?: any;
		type?: string;
		placeholder?: string;
		class?: string;
		[key: string]: unknown;
	}

	let { value = $bindable(''), type = 'text', placeholder, class: klass = '', ...rest }: Props = $props();
</script>

<input
	{type}
	{placeholder}
	bind:value
	class={cn(
		'w-full min-h-11 border border-black font-sans px-3 py-2.5 text-sm bg-white transition-colors duration-150',
		'placeholder:text-neutral-400 focus:outline-none focus:border-accent',
		'disabled:bg-neutral-50 disabled:text-neutral-400 disabled:cursor-not-allowed',
		klass
	)}
	{...rest}
/>
