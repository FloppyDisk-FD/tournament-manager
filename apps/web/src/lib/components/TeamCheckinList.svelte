<script lang="ts">
	import { api } from '$lib/api/client';
	import { success, error } from '$lib/stores/toast.svelte';

	/**
	 * 队长自助签到列表（赛事详情页 + /checkin 扫码页共用）。
	 * - tournamentId：赛事 id
	 * - teams：我的参赛队伍（兼容 id / teamId、logo_emoji / logoEmoji 字段）
	 * - 初始 checkedIn 状态由 teams 数据自带（/checkins/mine 返回 checkedIn 字段）；
	 *   详情页传入的本地队伍无该字段时由组件维护状态
	 */
	interface Props {
		tournamentId: string;
		teams: any[];
	}

	let { tournamentId, teams }: Props = $props();

	let checking = $state<string | null>(null);
	// 本地状态：记录本组件内签到动作后的最新结果（动作后优先于 props）。
	// 绝不直接修改 props 传入的队伍对象，避免不可变数据断言失败 / 父级状态不同步导致界面不更新。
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
		// 无本地记录 → 以服务端数据为准（/checkins/mine 返回的 checkedIn）
		return t?.checkedIn === true;
	}

	// 幂等签到：已签到是终态，不再调用会把状态翻转为“未签到”的 toggle API。
	// 请求中防重复触发；失败不乐观更新状态（保持请求前视图）。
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
				// 竞态下服务端返回未签到 → 如实提示，不伪装成功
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
		<div class="flex items-center justify-between gap-3 border border-black px-3 py-2 flex-wrap">
			<div class="flex items-center gap-2 min-w-0">
				<span class="shrink-0 text-lg" aria-hidden="true">{logoEmojiOf(t)}</span>
				<span class="text-sm font-black truncate">{t.name}</span>
				{#if checked}
					<span class="text-xs font-bold text-accent shrink-0">已签到</span>
				{/if}
			</div>
			<button
				onclick={() => doCheckin(t)}
				disabled={checked || busy}
				class="rounded-none font-sans font-bold border border-black px-3 py-1 text-xs transition-colors duration-150 active:opacity-70 disabled:opacity-50 {checked
					? 'bg-white text-accent'
					: 'bg-black text-white hover:bg-neutral-800'}"
			>
				{busy ? '处理中...' : (checked ? '已签到' : '我队签到')}
			</button>
		</div>
	{/each}
</div>
