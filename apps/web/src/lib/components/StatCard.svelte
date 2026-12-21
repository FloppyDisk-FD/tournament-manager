<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		label: string;
		value: number | string;
		accent?: boolean;
		class?: string;
		[key: string]: unknown;
	}

	let { label, value, accent = false, class: klass = '', ...rest }: Props = $props();
</script>

<div class={cn('bg-white p-4 md:p-5', klass)} {...rest}>
	<div class="font-mono text-[11px] text-neutral-500 uppercase tracking-[0.12em]">{label}</div>
	<div class={cn('font-black text-3xl md:text-4xl mt-2 tracking-[-0.03em] tabular-nums', accent ? 'text-accent' : 'text-black')}>
		{value}
	</div>
</div>
