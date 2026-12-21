<script lang="ts">
	import { cn } from '$lib/utils';
	import { TOURNAMENT_STATUS_MAP, TEAM_STATUS_MAP, type StatusVariant } from '$lib/constants/tournament';

	interface Props {
		status?: string | null;
		map?: Record<string, StatusVariant>;
		kind?: 'tournament' | 'team';
		class?: string;
	}

	let { status, map, kind = 'tournament', class: klass = '' }: Props = $props();

	let variant = $derived(
		(map ?? (kind === 'team' ? TEAM_STATUS_MAP : TOURNAMENT_STATUS_MAP))[status ?? ''],
	);
	let showDot = $derived(status === 'ongoing' || status === 'draft');
</script>

{#if variant}
	<span
		class={cn(
			'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold shrink-0 leading-tight',
			variant.variant,
			klass
		)}
	>
		{#if showDot}
			<span
				class="w-1.5 h-1.5 rounded-full shrink-0 {status === 'ongoing' ? 'bg-red-600 status-dot' : 'bg-emerald-600'}"
				aria-hidden="true"
			></span>
		{/if}
		{variant.label}
	</span>
{/if}
