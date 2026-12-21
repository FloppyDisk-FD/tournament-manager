<script lang="ts">
	import { PLAYER_ROLE_MAP } from '$lib/constants/tournament';
	import Input from '$lib/components/Input.svelte';
	import Select from '$lib/components/Select.svelte';
	import { Star, Trash2 } from 'lucide-svelte';

	interface Props {
		player: any;
		index: number;
		onSetCaptain: (index: number) => void;
		onRemovePlayer: (index: number) => void;
	}

	let { player, index, onSetCaptain, onRemovePlayer }: Props = $props();
</script>

<div class="rounded-xl border border-zinc-200 bg-white overflow-hidden shadow-xs">
	<div class="flex items-center justify-between gap-3 px-4 py-2.5 bg-zinc-50 border-b border-zinc-200">
		<div class="flex items-center gap-2 min-w-0">
			<span class="text-xs font-semibold tabular-nums text-zinc-400 shrink-0">{String(index + 1).padStart(2, '0')}</span>
			<span class="text-sm font-semibold text-zinc-900 truncate">{player.player_name || '未命名选手'}</span>
			{#if player.is_captain}
				<span class="inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20 px-2 py-0.5 text-[10px] font-semibold shrink-0">
					<Star size={10} fill="currentColor" aria-hidden="true" />
					队长
				</span>
			{/if}
		</div>
		<div class="flex items-center gap-1.5 shrink-0">
			<button
				type="button"
				onclick={() => onSetCaptain(index)}
				class="rounded-lg font-medium border px-2 py-1 text-xs inline-flex items-center gap-1 transition-colors {player.is_captain ? 'bg-zinc-950 text-white border-zinc-950' : 'bg-white text-zinc-600 border-zinc-200 hover:border-zinc-400 hover:text-zinc-950'}"
				title="设为队长"
			>
				<Star size={12} fill={player.is_captain ? 'currentColor' : 'none'} aria-hidden="true" />
				<span>{player.is_captain ? '队长' : '设队长'}</span>
			</button>
			<button
				type="button"
				onclick={() => onRemovePlayer(index)}
				class="rounded-lg border border-zinc-200 bg-white text-zinc-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50 p-1.5 transition-colors"
				title="删除选手"
				aria-label="删除选手"
			>
				<Trash2 size={13} aria-hidden="true" />
			</button>
		</div>
	</div>

	<div class="p-3.5 flex items-start gap-3.5">
		<div class="shrink-0 w-16 h-16 rounded-xl border border-zinc-200 bg-zinc-100 flex items-center justify-center overflow-hidden">
			{#if player.avatar_url}
				<img src={player.avatar_url} alt={player.player_name || '选手'} class="w-full h-full object-cover" />
			{:else}
				<span class="font-bold text-xl text-zinc-400">{player.player_name?.charAt(0) || '?'}</span>
			{/if}
		</div>

		<div class="flex-1 min-w-0 grid grid-cols-1 md:grid-cols-2 gap-2.5">
			<div>
				<label for="player-{index}-name" class="block text-xs font-medium text-zinc-500 mb-1">选手名</label>
				<Input id="player-{index}-name" bind:value={player.player_name} placeholder="选手名" />
			</div>
			<div>
				<label for="player-{index}-role" class="block text-xs font-medium text-zinc-500 mb-1">角色</label>
				<Select id="player-{index}-role" bind:value={player.player_role} options={Object.entries(PLAYER_ROLE_MAP).map(([value, label]) => ({ value, label }))} />
			</div>
			<div>
				<label for="player-{index}-game-id" class="block text-xs font-medium text-zinc-500 mb-1">游戏 ID</label>
				<Input id="player-{index}-game-id" bind:value={player.game_id} placeholder="游戏内 ID" />
			</div>
			<div>
				<label for="player-{index}-avatar" class="block text-xs font-medium text-zinc-500 mb-1">头像 URL</label>
				<Input id="player-{index}-avatar" type="url" bind:value={player.avatar_url} placeholder="https://..." />
			</div>
		</div>
	</div>
</div>
