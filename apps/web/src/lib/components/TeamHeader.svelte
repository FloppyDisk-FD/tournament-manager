<script lang="ts">
	interface Props {
		team: any;
		showSeed?: boolean;
		children?: import('svelte').Snippet;
	}

	let { team, showSeed = true, children }: Props = $props();

	function logoUrlOf(t: any): string | null {
		return t?.logoUrl ?? t?.logo_url ?? null;
	}
	function statusLabel(s: string | null | undefined): string {
		if (!s) return '';
		return s === 'active' ? '活跃' : s === 'eliminated' ? '已淘汰' : s === 'withdrawn' ? '已退出' : s;
	}
</script>

<div class="bg-white border-t-4 border-t-black border-x border-b border-neutral-300 px-5 py-5 md:px-6 md:py-6 mb-6">
	<div class="flex items-center gap-4 md:gap-5 flex-wrap">
		{#if logoUrlOf(team)}
			<img src={logoUrlOf(team)} alt={team.name} width={64} height={64} class="w-14 h-14 md:w-16 md:h-16 object-contain bg-white p-1 border border-neutral-300 shrink-0" />
		{:else if team.logo_emoji ?? team.logoEmoji}
			<div class="w-14 h-14 md:w-16 md:h-16 flex items-center justify-center border border-neutral-300 bg-neutral-50 text-3xl shrink-0" aria-hidden="true">{team.logo_emoji ?? team.logoEmoji}</div>
		{:else}
			<div class="w-14 h-14 md:w-16 md:h-16 flex items-center justify-center bg-black text-white text-xl font-black shrink-0" aria-hidden="true">
				{team.name?.slice(0, 1) ?? 'T'}
			</div>
		{/if}
		<div class="min-w-0 flex-1">
			<div class="flex items-center gap-3 flex-wrap">
				<h1 class="font-black text-2xl md:text-3xl tracking-[-0.03em] text-black truncate">{team.name}</h1>
				{#if team.status}
					<span class="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 {team.status === 'eliminated' ? 'bg-accent text-white' : 'bg-black text-white'}">
						{statusLabel(team.status)}
					</span>
				{/if}
			</div>
			{#if showSeed && (team.seed != null || team.group_label)}
				<div class="font-mono text-xs text-neutral-500 mt-1.5 uppercase tracking-[0.08em]">
					{#if team.seed != null}SEED #{team.seed}{/if}{#if team.seed != null && team.group_label} / {/if}{#if team.group_label}GROUP {team.group_label}{/if}
				</div>
			{/if}
		</div>
		{#if children}{@render children()}{/if}
	</div>
</div>
