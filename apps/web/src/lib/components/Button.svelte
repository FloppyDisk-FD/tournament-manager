<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		href?: string;
		/** 保留 Props 兼容性（移除大字英文滑入水印） */
		en?: string;
		variant?: 'primary' | 'secondary' | 'accent' | 'ghost';
		size?: 'md' | 'sm';
		disabled?: boolean;
		type?: 'button' | 'submit' | 'reset';
		onclick?: (e: MouseEvent) => void;
		class?: string;
		children?: import('svelte').Snippet;
		[key: string]: unknown;
	}

	let {
		href,
		en: _en = '',
		variant = 'primary',
		size = 'md',
		disabled = false,
		type = 'button',
		onclick,
		class: klass = '',
		children,
		...rest
	}: Props = $props();

	const variantMap = {
		primary: 'bg-black text-white border border-black hover:bg-accent hover:border-accent',
		secondary: 'bg-white text-black border border-neutral-300 hover:border-black hover:bg-neutral-50',
		accent: 'bg-accent text-white border border-accent hover:bg-black hover:border-black',
		ghost: 'bg-transparent text-neutral-700 border border-transparent hover:text-black hover:bg-neutral-100',
	};

	const base = $derived(
		cn(
			'inline-flex items-center justify-center gap-2 rounded-none font-semibold tracking-wide transition-colors duration-150 press disabled:opacity-45 disabled:cursor-not-allowed',
			variantMap[variant],
			size === 'md' ? 'min-h-10 px-5 py-2 text-sm' : 'min-h-8 px-3 py-1.5 text-xs',
		)
	);
</script>

{#if href}
	<a {href} class={cn(base, klass)} {...rest}>
		{@render children?.()}
	</a>
{:else}
	<button {type} {disabled} {onclick} class={cn(base, klass)} {...rest}>
		{@render children?.()}
	</button>
{/if}
