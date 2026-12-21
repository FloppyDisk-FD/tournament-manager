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

<div class={cn('rounded-xl border border-zinc-200 bg-white p-5 shadow-xs', klass)} {...rest}>
	<div class="text-xs text-zinc-500 font-medium">{label}</div>
	<div class={cn('font-bold text-3xl mt-1.5 tracking-tight tabular-nums', accent ? 'text-red-600' : 'text-zinc-950')}>
		{value}
	</div>
</div>
