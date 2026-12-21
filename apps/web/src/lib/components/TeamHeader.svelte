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

<div class="arena-surface rounded-2xl text-white p-6 md:p-7 mb-6 border border-white/10 shadow-md">
	<div class="flex items-center gap-4 md:gap-5 flex-wrap">
		{#if logoUrlOf(team)}
			<img src={logoUrlOf(team)} alt={team.name} width={64} height={64} class="w-14 h-14 md:w-16 md:h-16 rounded-xl object-contain bg-white p-1.5 border border-white/20 shrink-0" />
		{:else if team.logo_emoji ?? team.logoEmoji}
			<div class="w-14 h-14 md:w-16 md:h-16 rounded-xl flex items-center justify-center border border-white/15 bg-white/10 text-3xl shrink-0" aria-hidden="true">{team.logo_emoji ?? team.logoEmoji}</div>
		{:else}
			<div class="w-14 h-14 md:w-16 md:h-16 rounded-xl flex items-center justify-center border border-white/15 bg-white/10 text-xl font-bold text-white shrink-0" aria-hidden="true">
				{team.name?.slice(0, 1) ?? 'T'}
			</div>
		{/if}
		<div class="min-w-0 flex-1">
			<div class="flex items-center gap-3 flex-wrap">
				<h1 class="font-bold text-2xl md:text-3xl tracking-tight text-white truncate">{team.name}</h1>
				{#if team.status}
					<span class="inline-flex items-center gap-1.5 rounded-full bg-white/10 border border-white/15 px-2.5 py-0.5 text-xs font-medium text-zinc-200">
						<span class="w-1.5 h-1.5 rounded-full {team.status === 'eliminated' ? 'bg-red-500' : 'bg-emerald-400'}" aria-hidden="true"></span>
						{statusLabel(team.status)}
					</span>
				{/if}
			</div>
			{#if showSeed && (team.seed != null || team.group_label)}
				<div class="text-xs font-medium text-zinc-400 mt-1.5">
					{#if team.seed != null}种子 #{team.seed}{/if}{#if team.seed != null && team.group_label} · {/if}{#if team.group_label}分组 {team.group_label}{/if}
				</div>
			{/if}
		</div>
		{#if children}{@render children()}{/if}
	</div>
</div>
