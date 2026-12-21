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
		'w-full min-h-10 rounded-none border border-neutral-300 font-sans px-3 py-2 text-sm text-black bg-white transition-colors duration-150',
		'placeholder:text-neutral-400 focus:outline-none focus:border-black',
		'disabled:bg-neutral-50 disabled:text-neutral-400 disabled:cursor-not-allowed',
		klass
	)}
	{...rest}
/>
