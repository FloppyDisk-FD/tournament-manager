<script lang="ts">
	import { api } from '$lib/api/client';
	import { success, error } from '$lib/stores/toast.svelte';
	import { Check } from 'lucide-svelte';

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
		<div class="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 flex-wrap shadow-xs">
			<div class="flex items-center gap-2.5 min-w-0">
				<span class="shrink-0 text-lg leading-none" aria-hidden="true">{logoEmojiOf(t)}</span>
				<span class="text-sm font-semibold text-zinc-900 truncate">{t.name}</span>
				{#if checked}
					<span class="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20 px-2 py-0.5 text-[11px] font-semibold shrink-0">
						<Check size={11} strokeWidth={2.5} aria-hidden="true" />
						已签到
					</span>
				{/if}
			</div>
			<button
				type="button"
				onclick={() => doCheckin(t)}
				disabled={checked || busy}
				class="rounded-lg font-semibold px-3.5 py-1.5 text-xs transition-colors disabled:opacity-60 {checked
					? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
					: 'bg-zinc-950 text-white hover:bg-zinc-800'}"
			>
				{busy ? '处理中...' : checked ? '已签到' : '我队签到'}
			</button>
		</div>
	{/each}
</div>
