<script lang="ts">
	import { untrack } from 'svelte';
	import { api } from '$lib/api/client';
	import { ArrowRight, ArrowUp, ArrowDown, Shuffle } from 'lucide-svelte';
	import Button from '$lib/components/Button.svelte';
	import PanelHeader from '$lib/components/PanelHeader.svelte';
	import { success, error } from '$lib/stores/toast.svelte';

	interface Props {
		teams: any[];
		tournamentId: string;
		onclose: () => void;
	}

	let { teams, tournamentId, onclose }: Props = $props();

	let orderedTeams = $state(untrack(() => [...teams].sort((a, b) => (a.seed ?? 999) - (b.seed ?? 999))));
	let generating = $state(false);

	function moveTeam(idx: number, dir: -1 | 1) {
		const j = idx + dir;
		if (j < 0 || j >= orderedTeams.length) return;
		const arr = [...orderedTeams];
		[arr[idx], arr[j]] = [arr[j], arr[idx]];
		orderedTeams = arr;
	}

	function shuffleSeeds() {
		orderedTeams = [...orderedTeams].sort(() => Math.random() - 0.5);
	}

	async function generateBySeeds() {
		if (orderedTeams.length < 2) {
			error('至少需要 2 支队伍');
			return;
		}
		generating = true;
		try {
			await api.post(`/tournaments/${tournamentId}/generate`, {
				seed_by: 'manual',
				seed_order: orderedTeams.map((tm: any) => tm.id),
			});
			success('赛程生成成功');
			setTimeout(() => window.location.reload(), 600);
		} catch (e: any) {
			error(e.message);
		} finally {
			generating = false;
		}
	}
</script>

<div class="rounded-xl border border-zinc-200 bg-white mb-6 shadow-xs overflow-hidden animate-enter">
	<PanelHeader title="种子排位">
		{#snippet right()}
			<button
				type="button"
				onclick={onclose}
				class="text-xs font-semibold text-zinc-500 hover:text-zinc-950 transition-colors"
			>
				关闭
			</button>
		{/snippet}
	</PanelHeader>
	<div class="p-4">
		{#if orderedTeams.length === 0}
			<p class="text-sm text-zinc-500 font-medium text-center py-6">暂无队伍可排序</p>
		{:else}
			<div class="space-y-1.5">
				{#each orderedTeams as tm, i (tm.id)}
					<div class="flex items-center gap-3 rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 select-none hover:border-zinc-300 transition-colors">
						<span class="w-7 text-xs font-semibold tabular-nums text-zinc-400">#{i + 1}</span>
						{#if tm.logo_url}
							<img src={tm.logo_url} alt={tm.name} class="w-6 h-6 rounded object-contain bg-zinc-50 border border-zinc-200" />
						{:else if tm.logo_emoji}
							<span class="text-lg leading-none" aria-hidden="true">{tm.logo_emoji}</span>
						{/if}
						<span class="flex-1 font-semibold text-sm text-zinc-900 truncate">{tm.name}</span>
						<div class="flex gap-1 shrink-0">
							<button
								type="button"
								onclick={() => moveTeam(i, -1)}
								disabled={i === 0}
								class="rounded-md border border-zinc-200 bg-white p-1.5 text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
								aria-label="上移"
							>
								<ArrowUp size={13} aria-hidden="true" />
							</button>
							<button
								type="button"
								onclick={() => moveTeam(i, 1)}
								disabled={i === orderedTeams.length - 1}
								class="rounded-md border border-zinc-200 bg-white p-1.5 text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
								aria-label="下移"
							>
								<ArrowDown size={13} aria-hidden="true" />
							</button>
						</div>
					</div>
				{/each}
			</div>
			<p class="text-xs text-zinc-400 mt-2.5">使用箭头按钮调整种子顺序，排在最前的队伍将获得更高种子位。</p>
			<div class="mt-4 flex flex-wrap items-center gap-2.5">
				<Button onclick={generateBySeeds} disabled={generating}>
					<ArrowRight size={14} class="shrink-0" aria-hidden="true" />
					{generating ? '生成中...' : '按此顺序生成赛程'}
				</Button>
				<Button variant="secondary" onclick={shuffleSeeds}>
					<Shuffle size={14} class="shrink-0" aria-hidden="true" />
					随机打乱
				</Button>
			</div>
		{/if}
	</div>
</div>
