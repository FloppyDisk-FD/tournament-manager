<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { api } from '$lib/api/client';
	import BackLink from '$lib/components/BackLink.svelte';
	import PanelHeader from '$lib/components/PanelHeader.svelte';
	import TeamHeader from '$lib/components/TeamHeader.svelte';
	import StatusBadge from '$lib/components/StatusBadge.svelte';

	let profile = $state<any>(null);
	let loaded = $state(false);

	const teamId = $derived(page.params.id);

	onMount(async () => {
		try {
			profile = await api.get<any>(`/public/teams/${teamId}/profile`);
		} catch { /* ignore */ } finally {
			loaded = true;
		}
	});

	const winRate = $derived.by(() => {
		if (!profile?.stats || profile.stats.played === 0) return null;
		return Math.round((profile.stats.wins / profile.stats.played) * 100);
	});
</script>

<svelte:head>
	<title>{profile?.name ? `${profile.name} — 战队主页` : '战队主页'} — Tournix</title>
</svelte:head>

<div class="min-h-screen px-4 md:px-8 py-6 md:py-8 max-w-5xl mx-auto">
	<BackLink href="/teams" class="mb-5 inline-flex">← 队伍库</BackLink>

	{#if !loaded}
		<div class="mb-6" aria-hidden="true">
			<div class="skeleton h-24 w-full mb-5"></div>
			<div class="grid grid-cols-1 md:grid-cols-2 gap-5">
				<div class="border border-neutral-300 bg-white p-4">
					<div class="skeleton h-4 w-24 mb-3"></div>
					<div class="skeleton h-5 w-3/4 mb-2"></div>
					<div class="skeleton h-4 w-1/2"></div>
				</div>
				<div class="border border-neutral-300 bg-white p-4">
					<div class="skeleton h-4 w-24 mb-3"></div>
					<div class="skeleton h-5 w-2/3 mb-2"></div>
					<div class="skeleton h-4 w-1/3"></div>
				</div>
			</div>
		</div>
	{:else if !profile}
		<div class="border border-neutral-300 bg-white p-8 text-center text-sm font-medium text-neutral-500">队伍不存在或已被删除</div>
	{:else}
		<TeamHeader team={profile} showSeed={false} />

		<div class="grid grid-cols-1 md:grid-cols-2 gap-5">
			<!-- 战绩统计 -->
			<div class="border border-neutral-300 bg-white">
				<PanelHeader title="历史战绩" watermark="Record" />
				{#if profile.stats.played === 0}
					<div class="px-4 py-10 text-center text-sm font-medium text-neutral-400">暂无已结束的比赛记录</div>
				{:else}
					<div class="grid grid-cols-3 divide-x divide-neutral-200 border-b border-neutral-200">
						<div class="px-4 py-5 text-center">
							<div class="font-mono text-2xl font-bold tabular-nums text-black">{profile.stats.played}</div>
							<div class="text-xs font-medium text-neutral-500 mt-1">场次</div>
						</div>
						<div class="px-4 py-5 text-center">
							<div class="font-mono text-2xl font-bold tabular-nums text-black">{profile.stats.wins}</div>
							<div class="text-xs font-medium text-neutral-500 mt-1">胜</div>
						</div>
						<div class="px-4 py-5 text-center">
							<div class="font-mono text-2xl font-bold tabular-nums text-accent">{profile.stats.losses}</div>
							<div class="text-xs font-medium text-neutral-500 mt-1">负</div>
						</div>
					</div>
					<div class="px-4 py-3 flex items-center justify-between bg-neutral-50">
						<span class="text-xs font-medium text-neutral-500">胜率</span>
						<span class="font-mono text-sm font-semibold tabular-nums text-black">{winRate}%</span>
					</div>
				{/if}
			</div>

			<!-- 参赛赛事 -->
			<div class="border border-neutral-300 bg-white">
				<PanelHeader title="参赛赛事" watermark="Events" meta={profile.tournaments.length ? `${profile.tournaments.length} 项` : undefined} />
				{#if profile.tournaments.length === 0}
					<div class="px-4 py-10 text-center text-sm font-medium text-neutral-400">尚未参加过赛事</div>
				{:else}
					<ul class="divide-y divide-neutral-200">
						{#each profile.tournaments as t}
							<li class="flex items-center justify-between gap-3 px-4 py-3">
								<a href="/tournaments/{t.tournamentId}" class="text-sm font-semibold text-black hover:text-accent transition-colors duration-150 truncate">{t.tournamentName}</a>
								<div class="flex items-center gap-2 shrink-0">
									<a href="/tournaments/{t.tournamentId}/teams/{teamId}" class="text-xs font-semibold text-accent hover:text-black transition-colors whitespace-nowrap" title="本赛事内详情（种子/分组/积分）">赛事详情 →</a>
									{#if t.seed != null}
										<span class="font-mono text-xs font-semibold border border-neutral-300 bg-neutral-50 px-1.5 py-0.5 tabular-nums">#{t.seed}</span>
									{/if}
									<StatusBadge status={t.status} />
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</div>

			<!-- 成员 -->
			<div class="border border-neutral-300 bg-white">
				<PanelHeader title="成员" watermark="Roster" meta={profile.players.length ? `${profile.players.length} 人` : undefined} />
				{#if profile.players.length === 0}
					<div class="px-4 py-10 text-center text-sm font-medium text-neutral-400">暂无成员</div>
				{:else}
					<ul class="divide-y divide-neutral-200">
						{#each profile.players as p}
							<li class="flex items-center gap-3 px-4 py-3">
								{#if p.avatarUrl}
									<img src={p.avatarUrl} alt="" class="w-7 h-7 object-cover border border-neutral-300 shrink-0" />
								{:else}
									<span class="w-7 h-7 flex items-center justify-center bg-black text-white text-xs font-semibold shrink-0">{p.name?.slice(0, 1) ?? '?'}</span>
								{/if}
								<span class="text-sm font-semibold text-black truncate">{p.name}</span>
								{#if p.isCaptain}
									<span class="text-xs font-semibold bg-black text-white px-1.5 py-0.5 shrink-0">队长</span>
								{/if}
								{#if p.role && p.role !== 'player'}
									<span class="text-xs font-medium text-neutral-500 shrink-0">{p.role}</span>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
			</div>

			<!-- 近期比赛 -->
			<div class="border border-neutral-300 bg-white">
				<PanelHeader title="近期比赛" watermark="Matches" />
				{#if profile.recent.length === 0}
					<div class="px-4 py-10 text-center text-sm font-medium text-neutral-400">暂无近期比赛</div>
				{:else}
					<ul class="divide-y divide-neutral-200">
						{#each profile.recent as m}
							<li class="flex items-center justify-between gap-3 px-4 py-3">
								<div class="min-w-0">
									<div class="text-xs font-medium text-neutral-500 truncate">{m.tournamentName}</div>
									{#if m.opponentId}
										<a href="/teams/{m.opponentId}" class="text-sm font-semibold text-black hover:text-accent transition-colors duration-150 truncate block">vs {m.opponentName ?? '对手'}</a>
									{:else}
										<span class="text-sm font-medium text-neutral-400 truncate block">vs 轮空</span>
									{/if}
								</div>
								<div class="flex items-center gap-2 shrink-0">
									<span class="font-mono text-sm font-semibold tabular-nums text-black">{m.myScore ?? '-'} : {m.oppScore ?? '-'}</span>
									<span class="text-xs font-semibold px-2 py-0.5 {m.won ? 'bg-black text-white' : 'bg-accent text-white'}">{m.won ? '胜' : '负'}</span>
								</div>
							</li>
						{/each}
					</ul>
				{/if}
			</div>
		</div>
	{/if}
</div>
