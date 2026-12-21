<script lang="ts">
	import { untrack } from 'svelte';
	import { api } from '$lib/api/client';
	import { ArrowRight } from 'lucide-svelte';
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

<div class="border border-black bg-white mb-6 animate-enter">
	<PanelHeader title="种子排位" watermark="Seeding">
		{#snippet right()}
			<button
				type="button"
				onclick={onclose}
				class="text-xs font-semibold text-neutral-600 hover:text-black transition-colors"
			>
				关闭
			</button>
		{/snippet}
	</PanelHeader>
	<div class="p-4">
		{#if orderedTeams.length === 0}
			<p class="text-sm text-neutral-500 font-medium text-center py-4">暂无队伍可排序</p>
		{:else}
			<div class="divide-y divide-neutral-200 border border-neutral-300">
				{#each orderedTeams as tm, i (tm.id)}
					<div class="flex items-center gap-3 bg-white px-3.5 py-2.5 select-none hover:bg-neutral-50 transition-colors">
						<span class="w-8 font-mono text-xs font-semibold tabular-nums text-neutral-400">#{i + 1}</span>
						{#if tm.logo_url}
							<img src={tm.logo_url} alt={tm.name} class="w-5 h-5 object-contain" />
						{:else if tm.logo_emoji}
							<span class="text-lg leading-none" aria-hidden="true">{tm.logo_emoji}</span>
						{/if}
						<span class="flex-1 font-semibold text-sm text-black truncate">{tm.name}</span>
						<div class="flex gap-1 shrink-0">
							<button type="button" onclick={() => moveTeam(i, -1)} disabled={i === 0}
								class="border border-neutral-300 px-2 py-0.5 text-xs font-semibold hover:border-black disabled:opacity-30 disabled:cursor-not-allowed transition-colors" aria-label="上移">↑</button>
							<button type="button" onclick={() => moveTeam(i, 1)} disabled={i === orderedTeams.length - 1}
								class="border border-neutral-300 px-2 py-0.5 text-xs font-semibold hover:border-black disabled:opacity-30 disabled:cursor-not-allowed transition-colors" aria-label="下移">↓</button>
						</div>
					</div>
				{/each}
			</div>
			<p class="text-xs text-neutral-400 mt-2.5">使用箭头按钮调整种子顺序。</p>
			<div class="mt-4 flex flex-wrap items-center gap-2">
				<Button onclick={generateBySeeds} disabled={generating}>
					<ArrowRight size={14} class="shrink-0" aria-hidden="true" />
					{generating ? '生成中...' : '按此顺序生成赛程'}
				</Button>
				<Button variant="secondary" onclick={shuffleSeeds}>
					随机打乱
				</Button>
			</div>
		{/if}
	</div>
</div>
