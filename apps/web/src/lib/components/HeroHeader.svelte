<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		title: string;
		en?: string;
		badge?: string;
		subtitle?: string;
		class?: string;
	}

	let { title, en, badge, subtitle, class: klass = '' }: Props = $props();
</script>

<div class={cn('bg-white border-t-4 border-t-black border-x border-b border-neutral-300 px-6 py-6 md:px-8 md:py-7 mb-6', klass)}>
	<div class="flex items-start justify-between gap-4">
		<div class="min-w-0">
			{#if badge || en}
				<div class="flex items-center gap-2 mb-2">
					<span class="inline-block w-1.5 h-1.5 bg-accent shrink-0" aria-hidden="true"></span>
					<span class="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-500">
						{badge || en}
					</span>
				</div>
			{/if}
			<h1 class="font-black text-2xl md:text-3xl tracking-[-0.03em] text-black leading-tight">{title}</h1>
			{#if subtitle}
				<p class="text-sm text-neutral-500 mt-1.5">{subtitle}</p>
			{/if}
		</div>
		{#if en && badge && en.toLowerCase() !== badge.toLowerCase()}
			<span class="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.16em] text-neutral-400 pt-1 shrink-0 select-none">
				// {en}
			</span>
		{/if}
	</div>
</div>
