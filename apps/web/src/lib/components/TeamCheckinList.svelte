<script lang="ts">
	import { api } from '$lib/api/client';
	import { success, error } from '$lib/stores/toast.svelte';

	interface Props {
		tournamentId: string;
		teams: any[];
	}

	let { tournamentId, teams }: Props = $props();

	let checking = $state<string | null>(null);
	let localState = $state<Record<string, boolean>>({});

	function teamIdOf(t: any): string {
		return t?.teamId ?? t?.id ?? '';
	}
	function logoEmojiOf(t: any): string {
		return t?.logo_emoji ?? t?.logoEmoji ?? '🏆';
	}
	function isChecked(t: any): boolean {
		const id = teamIdOf(t);
		if (id in localState) return localState[id];
		return t?.checkedIn === true;
	}

	async function doCheckin(t: any) {
		const id = teamIdOf(t);
		if (!id || checking || isChecked(t)) return;
		checking = id;
		try {
			const res = await api.post<{ checkedIn: boolean }>(`/tournaments/${tournamentId}/checkins/self/${id}`);
			localState[id] = res.checkedIn;
			if (res.checkedIn) {
				success('签到成功');
			} else {
				error('签到未完成，请刷新后重试');
			}
		} catch (e: any) {
			error(e.message || '签到失败');
		} finally {
			checking = null;
		}
	}
</script>

<div class="space-y-2">
	{#each teams as t (teamIdOf(t))}
		{@const checked = isChecked(t)}
		{@const busy = checking === teamIdOf(t)}
		<div class="flex items-center justify-between gap-3 border border-neutral-300 bg-white px-3.5 py-2.5 flex-wrap">
			<div class="flex items-center gap-2.5 min-w-0">
				<span class="shrink-0 text-lg leading-none" aria-hidden="true">{logoEmojiOf(t)}</span>
				<span class="text-sm font-semibold text-black truncate">{t.name}</span>
				{#if checked}
					<span class="font-mono text-[11px] font-semibold uppercase tracking-wider bg-neutral-100 text-neutral-700 border border-neutral-300 px-1.5 py-0.5 shrink-0">已签到</span>
				{/if}
			</div>
			<button
				onclick={() => doCheckin(t)}
				disabled={checked || busy}
				class="font-semibold border px-3 py-1.5 text-xs transition-colors disabled:opacity-50 {checked
					? 'bg-neutral-50 text-neutral-500 border-neutral-300'
					: 'bg-black text-white border-black hover:bg-accent hover:border-accent'}"
			>
				{busy ? '处理中...' : checked ? '已签到' : '我队签到'}
			</button>
		</div>
	{/each}
</div>
