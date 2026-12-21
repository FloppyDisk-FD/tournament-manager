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
</script>

{#if variant}
	<span class={cn('inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-semibold tracking-wide shrink-0 leading-tight', variant.variant, klass)}>
		{#if status === 'ongoing'}
			<span class="w-1.5 h-1.5 rounded-full bg-white status-dot shrink-0" aria-hidden="true"></span>
		{/if}
		{variant.label}
	</span>
{/if}
