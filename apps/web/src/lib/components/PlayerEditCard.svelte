<script lang="ts">
	import { PLAYER_ROLE_MAP } from '$lib/constants/tournament';
	import Input from '$lib/components/Input.svelte';
	import Select from '$lib/components/Select.svelte';

	interface Props {
		player: any;
		index: number;
		onSetCaptain: (index: number) => void;
		onRemovePlayer: (index: number) => void;
	}

	let { player, index, onSetCaptain, onRemovePlayer }: Props = $props();
</script>

<div class="border border-neutral-300 bg-white">
	<div class="flex items-center justify-between gap-3 px-3.5 py-2 bg-neutral-50 border-b border-black">
		<div class="flex items-center gap-2 min-w-0">
			<span class="font-mono text-xs font-semibold tabular-nums text-neutral-400 shrink-0">{String(index + 1).padStart(2, '0')}</span>
			<span class="text-sm font-bold text-black truncate">{player.player_name || '未命名选手'}</span>
			{#if player.is_captain}
				<span class="text-[10px] font-semibold bg-black text-white px-1.5 py-0.5 shrink-0">队长</span>
			{/if}
		</div>
		<div class="flex items-center gap-1.5 shrink-0">
			<button
				type="button"
				onclick={() => onSetCaptain(index)}
				class="border px-2 py-0.5 text-xs font-semibold transition-colors {player.is_captain ? 'bg-black text-white border-black' : 'bg-white text-neutral-700 border-neutral-300 hover:border-black'}"
				title="设为队长"
			>
				{player.is_captain ? '★ 队长' : '设队长'}
			</button>
			<button
				type="button"
				onclick={() => onRemovePlayer(index)}
				class="border border-neutral-300 bg-white text-accent px-2 py-0.5 text-xs font-semibold hover:border-accent transition-colors"
				title="删除选手"
			>
				删除
			</button>
		</div>
	</div>

	<div class="p-3.5 flex items-start gap-3.5">
		<div class="shrink-0 w-16 h-16 border border-neutral-300 bg-neutral-50 flex items-center justify-center overflow-hidden">
			{#if player.avatar_url}
				<img src={player.avatar_url} alt={player.player_name || '选手'} class="w-full h-full object-cover" />
			{:else}
				<span class="font-bold text-xl text-neutral-400">{player.player_name?.charAt(0) || '?'}</span>
			{/if}
		</div>

		<div class="flex-1 min-w-0 grid grid-cols-1 md:grid-cols-2 gap-2.5">
			<div>
				<label for="player-{index}-name" class="block font-mono text-[10px] uppercase tracking-[0.1em] text-neutral-500 mb-1">选手名</label>
				<Input id="player-{index}-name" bind:value={player.player_name} placeholder="选手名" />
			</div>
			<div>
				<label for="player-{index}-role" class="block font-mono text-[10px] uppercase tracking-[0.1em] text-neutral-500 mb-1">角色</label>
				<Select id="player-{index}-role" bind:value={player.player_role} options={Object.entries(PLAYER_ROLE_MAP).map(([value, label]) => ({ value, label }))} />
			</div>
			<div>
				<label for="player-{index}-game-id" class="block font-mono text-[10px] uppercase tracking-[0.1em] text-neutral-500 mb-1">游戏 ID</label>
				<Input id="player-{index}-game-id" bind:value={player.game_id} placeholder="游戏内 ID" />
			</div>
			<div>
				<label for="player-{index}-avatar" class="block font-mono text-[10px] uppercase tracking-[0.1em] text-neutral-500 mb-1">头像 URL</label>
				<Input id="player-{index}-avatar" type="url" bind:value={player.avatar_url} placeholder="https://..." />
			</div>
		</div>
	</div>
</div>
