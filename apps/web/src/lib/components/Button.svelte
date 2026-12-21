<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		href?: string;
		/** 保留 Props 兼容性（新版商业风格不再渲染滑入英文水印） */
		en?: string;
		variant?: 'primary' | 'accent' | 'secondary' | 'ghost';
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
		primary: 'bg-zinc-950 text-white hover:bg-zinc-800 border border-zinc-950 shadow-xs',
		accent: 'bg-red-600 text-white hover:bg-red-700 border border-red-600 shadow-xs',
		secondary: 'bg-white text-zinc-900 hover:bg-zinc-50 border border-zinc-300 shadow-xs',
		ghost: 'bg-transparent text-zinc-700 hover:bg-zinc-100 hover:text-zinc-950 border border-transparent',
	};

	const base = $derived(
		cn(
			'inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-all duration-150 press disabled:opacity-50 disabled:pointer-events-none',
			variantMap[variant],
			size === 'md' ? 'min-h-10 px-4 py-2 text-sm' : 'min-h-8 px-3 py-1.5 text-xs',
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
