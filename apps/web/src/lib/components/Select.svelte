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
		'w-full min-h-10 rounded-none border border-neutral-300 font-sans px-3 py-2 text-sm text-black bg-white transition-colors duration-150',
		'disabled:bg-neutral-50 disabled:text-neutral-400 disabled:cursor-not-allowed',
		'focus:outline-none focus:border-black',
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
