<script lang="ts">
	import { cn } from '$lib/utils';

	interface Option {
		value: string;
		label: string;
	}

	interface Props {
		value?: any;
		options?: Option[];
		placeholder?: string;
		class?: string;
		[key: string]: unknown;
	}

	let { value = $bindable(''), options = [], placeholder = '', class: klass = '', ...rest }: Props = $props();
</script>

<select
	bind:value
	class={cn(
		'w-full min-h-10 rounded-lg border border-zinc-300 font-sans px-3 py-2 text-sm text-zinc-950 bg-white shadow-xs transition-all duration-150',
		'disabled:bg-zinc-50 disabled:text-zinc-400 disabled:cursor-not-allowed',
		'focus:outline-none focus:border-zinc-900 focus:ring-2 focus:ring-zinc-900/10',
		klass
	)}
	{...rest}
>
	{#if placeholder}
		<option value="" disabled selected={value === ''}>{placeholder}</option>
	{/if}
	{#each options as opt}
		<option value={opt.value}>{opt.label}</option>
	{/each}
</select>
