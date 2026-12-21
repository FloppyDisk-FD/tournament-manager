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
		'w-full min-h-10 rounded-lg border border-zinc-300 font-sans px-3.5 py-2 text-sm text-zinc-950 bg-white shadow-xs transition-all duration-150',
		'placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10',
		'disabled:bg-zinc-50 disabled:text-zinc-400 disabled:cursor-not-allowed',
		klass
	)}
	{...rest}
/>
