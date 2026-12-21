<script lang="ts">
	import { onMount } from 'svelte';
	import { fade } from 'svelte/transition';
	import { cn } from '$lib/utils';
	import { goto } from '$app/navigation';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import StatusBadge from '$lib/components/StatusBadge.svelte';
	import TournamentCard from '$lib/components/TournamentCard.svelte';
	import { FORMAT_MAP } from '$lib/constants/tournament';
	import { detectLang, translate, type Lang, type TKey } from '$lib/stores/i18n.svelte';

	import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play, Trophy } from 'lucide-svelte';

	let lang = $state<Lang>(detectLang());
	function t(key: TKey) { return translate(key, lang); }

	let { data } = $props();

	const filters = [
		{ value: '', label: '全部' },
		{ value: 'ongoing', label: '进行中' },
		{ value: 'completed', label: '已结束', href: '/tournaments/archived' },
		{ value: 'draft', label: '报名中' },
	];

	function setFilter(status: string) {
		const target = status ? `/?status=${encodeURIComponent(status)}` : '/';
		goto(target);
	}

	const allTournaments = $derived(data.allTournaments ?? []);
	const currentStatus = $derived(data.currentStatus);

	// 状态筛选在客户端执行（服务端只拉一次全量数据）
	const visibleTournaments = $derived(
		allTournaments.filter((t) => !currentStatus || t.status === currentStatus),
	);

	// 赛事总览：优先展示报名中（draft），其次进行中（ongoing），再按创建时间倒序
	const overview = $derived(
		[...visibleTournaments]
			.sort((a, b) => {
				const rank = (s: string | null | undefined) => (s === 'draft' ? 0 : s === 'ongoing' ? 1 : 2);
				const r = rank(a.status) - rank(b.status);
				if (r !== 0) return r;
				return String(b.createdAt ?? b.id ?? '').localeCompare(String(a.createdAt ?? a.id ?? ''));
			})
			.slice(0, 6),
	);
	const ongoingCount = $derived(allTournaments.filter((t) => t.status === 'ongoing').length);
	const openCount = $derived(allTournaments.filter((t) => t.status === 'draft').length);
	const featuredTournament = $derived(overview[0] ?? allTournaments[0] ?? null);
	let failedCovers = $state<Record<string, boolean>>({});

	const carouselItems = $derived(allTournaments.filter((t) => t.coverImage ?? t.cover_image));
	let carouselIndex = $state(0);
	let carouselTimer: ReturnType<typeof setInterval> | undefined;
	let carouselPausedUser = $state(false);
	let carouselPausedVisible = $state(false);
	let prefersReduced = $state(false);

	function reducedMotion(): boolean {
		return prefersReduced;
	}

	function carouselGo(i: number) {
		if (carouselItems.length < 2) return;
		carouselIndex = ((i % carouselItems.length) + carouselItems.length) % carouselItems.length;
		resetTimer();
	}

	function carouselNext() {
		if (carouselItems.length < 2 || !carouselPlaying) return;
		carouselGo(carouselIndex + 1);
	}

	function carouselPrev() {
		carouselGo(carouselIndex - 1);
	}

	function resetTimer() {
		clearInterval(carouselTimer);
		if (reducedMotion() || carouselItems.length < 2) return;
		carouselTimer = setInterval(carouselNext, 5000);
	}

	function pauseCarousel() {
		carouselPausedUser = true;
	}

	function resumeCarousel() {
		carouselPausedUser = false;
		resetTimer();
	}
	/** 轮播是否正在自动播放：reduced-motion 或用户暂停/标签页不可见时停 */
	const carouselPlaying = $derived(!reducedMotion() && !carouselPausedUser && !carouselPausedVisible);

	onMount(() => {
		const mq = matchMedia('(prefers-reduced-motion: reduce)');
		prefersReduced = mq.matches;
		const onMqChange = () => (prefersReduced = mq.matches);
		mq.addEventListener('change', onMqChange);
		resetTimer();
		const schedule = () => {
			carouselPausedVisible = document.hidden;
			if (!document.hidden && !carouselPausedUser) resetTimer();
		};
		document.addEventListener('visibilitychange', schedule);
		return () => {
			clearInterval(carouselTimer);
			mq.removeEventListener('change', onMqChange);
			document.removeEventListener('visibilitychange', schedule);
		};
	});

	function onCarouselKeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowLeft') {
			e.preventDefault();
			carouselPrev();
		} else if (e.key === 'ArrowRight') {
			e.preventDefault();
			carouselNext();
		}
	}

	const carouselItem = $derived(carouselItems[carouselIndex] ?? null);
	const carouselCover = $derived(carouselItem ? (carouselItem.coverImage ?? carouselItem.cover_image ?? '') : '');
</script>

<svelte:head>
	<title>Tournix — 首页</title>
</svelte:head>

<!-- Hero: 深曜石竞技场 -->
<section class="arena-surface text-white border-b border-white/10 px-4 md:px-8 lg:px-16 py-12 md:py-16 lg:py-20">
	<div class="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-10 lg:gap-14 items-center">
		<!-- 左侧：品牌价值 + 行动按钮 + 实时数据 -->
		<div>
			<div class="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/10 px-3 py-1 mb-5">
				<span class="w-1.5 h-1.5 rounded-full bg-red-500 status-dot shrink-0" aria-hidden="true"></span>
				<span class="text-[11px] font-semibold uppercase tracking-wider text-zinc-200">Esports Tournament Platform</span>
			</div>
			<h1 class="font-bold text-4xl md:text-5xl lg:text-[56px] leading-[1.12] tracking-tight text-white mb-5">
				专业、顺滑的<br />电竞赛事管理平台
			</h1>
			<p class="text-sm md:text-base text-zinc-400 max-w-xl leading-relaxed mb-8">
				一站式完成报名审核、签到排种、赛程编排与 OBS 直播挂件。支持单败淘汰、双败淘汰、循环联赛与瑞士轮四种赛制。
			</p>

			<div class="flex flex-wrap gap-3 mb-10">
				<a
					href="#tournaments"
					class="inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold px-6 py-3 bg-red-600 text-white hover:bg-red-500 shadow-lg shadow-red-600/20 transition-all duration-150 press"
				>
					浏览赛事
					<ArrowRight size={16} class="shrink-0" aria-hidden="true" />
				</a>
				<a
					href="/tournaments"
					class="inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold px-6 py-3 bg-white/10 text-white border border-white/15 hover:bg-white/15 transition-all duration-150 press"
				>
					发现全部赛事
				</a>
				<a
					href="/tournaments/archived"
					class="inline-flex items-center justify-center gap-1 rounded-lg text-sm font-medium px-4 py-3 text-zinc-300 hover:text-white hover:bg-white/5 transition-colors duration-150"
				>
					历史归档
				</a>
			</div>

			<div class="grid grid-cols-3 max-w-md pt-6 border-t border-white/10 gap-6">
				<div>
					<div class="text-2xl md:text-3xl font-bold text-white tabular-nums">{allTournaments.length}</div>
					<div class="text-xs text-zinc-400 mt-1">公开赛事</div>
				</div>
				<div>
					<div class="text-2xl md:text-3xl font-bold text-red-400 tabular-nums">{ongoingCount}</div>
					<div class="text-xs text-zinc-400 mt-1">正在进行</div>
				</div>
				<div>
					<div class="text-2xl md:text-3xl font-bold text-emerald-400 tabular-nums">{openCount}</div>
					<div class="text-xs text-zinc-400 mt-1">开放报名</div>
				</div>
			</div>
		</div>

		<!-- 右侧：暗色玻璃焦点赛事卡片 / 封面轮播 -->
		<div
			class="relative rounded-2xl border border-white/15 bg-zinc-900/90 shadow-2xl overflow-hidden backdrop-blur-sm"
			role="group"
			aria-roledescription="轮播"
			aria-label="赛事封面轮播"
			onmouseenter={pauseCarousel}
			onmouseleave={resumeCarousel}
			onfocusin={pauseCarousel}
			onfocusout={resumeCarousel}
		>
			<p class="sr-only" aria-live="polite">
				{#if carouselItems.length > 0}
					第 {carouselIndex + 1} 张，共 {carouselItems.length} 张{carouselItem?.name ? `：${carouselItem.name}` : ''}
				{:else}
					暂无赛事封面
				{/if}
			</p>
			{#if carouselItem}
				<a href="/tournaments/{carouselItem.id}" class="block relative h-64 md:h-80 overflow-hidden group">
				{#key carouselIndex}
					{#if carouselCover && !failedCovers[carouselItem.id]}
						<img src={carouselCover} alt={carouselItem.name} onerror={() => (failedCovers = { ...failedCovers, [carouselItem.id]: true })} class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" transition:fade={{ duration: reducedMotion() ? 0 : 300 }} />
					{:else}
						<div class="arena-surface w-full h-full flex items-center justify-center text-white" transition:fade={{ duration: reducedMotion() ? 0 : 300 }}>
							<Trophy size={56} class="text-white/20" aria-hidden="true" />
						</div>
					{/if}
				{/key}
					<div class="absolute inset-0 bg-gradient-to-t from-zinc-950/95 via-zinc-950/35 to-transparent" aria-hidden="true"></div>
					<div class="absolute bottom-0 left-0 right-0 p-5 md:p-6">
						<div class="flex items-center gap-2 mb-2">
							<StatusBadge status={carouselItem.status} />
							<span class="text-xs font-medium text-zinc-300">{FORMAT_MAP[carouselItem.format] ?? carouselItem.format}</span>
							{#if (carouselItem.entryFee ?? 0) > 0}
								<span class="text-[11px] font-semibold bg-white/15 backdrop-blur-sm border border-white/20 text-white rounded-full px-2 py-0.5 shrink-0 tabular-nums">¥{carouselItem.entryFee}</span>
							{/if}
						</div>
						<h3 class="font-bold text-xl md:text-2xl tracking-tight text-white truncate">{carouselItem.name}</h3>
						{#if carouselItem.game}
							<p class="text-xs text-zinc-400 mt-1">{carouselItem.game}</p>
						{/if}
					</div>
				</a>
				{#if carouselItems.length > 1}
					{#if !reducedMotion()}
						<button
							type="button"
							onclick={() => (carouselPlaying ? pauseCarousel() : resumeCarousel())}
							class="absolute top-3 right-3 w-9 h-9 rounded-full flex items-center justify-center border border-white/20 bg-black/50 backdrop-blur-sm text-white hover:bg-black/80 transition-colors"
							aria-label={carouselPlaying ? '暂停自动播放' : '继续自动播放'}
							aria-pressed={!carouselPlaying}
						>
							{#if carouselPlaying}
								<Pause size={14} class="shrink-0" aria-hidden="true" />
							{:else}
								<Play size={14} class="shrink-0" aria-hidden="true" />
							{/if}
						</button>
					{/if}
					<button
						type="button"
						onclick={carouselPrev}
						onkeydown={onCarouselKeydown}
						class="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center border border-white/20 bg-black/50 backdrop-blur-sm text-white hover:bg-black/80 transition-colors"
						aria-label="上一张"
					>
						<ChevronLeft size={16} class="shrink-0" aria-hidden="true" />
					</button>
					<button
						type="button"
						onclick={carouselNext}
						onkeydown={onCarouselKeydown}
						class="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center border border-white/20 bg-black/50 backdrop-blur-sm text-white hover:bg-black/80 transition-colors"
						aria-label="下一张"
					>
						<ChevronRight size={16} class="shrink-0" aria-hidden="true" />
					</button>
					<div class="absolute bottom-4 right-5 flex gap-1.5" role="tablist" aria-label="轮播分页">
						{#each carouselItems as _, i}
							<button
								type="button"
								role="tab"
								aria-selected={i === carouselIndex}
								aria-label={`第 ${i + 1} 张，共 ${carouselItems.length} 张`}
								tabindex={i === carouselIndex ? 0 : -1}
								onclick={() => carouselGo(i)}
								onkeydown={onCarouselKeydown}
								class={cn('h-1.5 rounded-full transition-all duration-200', i === carouselIndex ? 'w-6 bg-white' : 'w-1.5 bg-white/40 hover:bg-white/70')}
							></button>
						{/each}
					</div>
				{/if}
			{:else}
				<div class="flex flex-col">
					<div class="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
						<span class="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200">
							<span class="inline-block w-2 h-2 rounded-full bg-red-500 status-dot" aria-hidden="true"></span>
							焦点赛事 · Live Snapshot
						</span>
						<span class="text-[11px] font-medium text-zinc-500">实时同步</span>
					</div>
					{#if featuredTournament}
						<div class="p-6 flex flex-col gap-5">
							<div>
								<div class="flex items-center gap-2 mb-3">
									<StatusBadge status={featuredTournament.status} />
									<span class="text-xs font-medium text-zinc-400">{FORMAT_MAP[featuredTournament.format] ?? featuredTournament.format}</span>
									{#if featuredTournament.maxTeams}
										<span class="text-xs font-medium text-zinc-500 tabular-nums ml-auto">{featuredTournament.maxTeams} 队规模</span>
									{/if}
								</div>
								<h3 class="font-bold text-2xl tracking-tight text-white">{featuredTournament.name}</h3>
								<p class="text-sm text-zinc-400 mt-1.5">{featuredTournament.game || '综合电竞赛事'}</p>
							</div>
							<a
								href="/tournaments/{featuredTournament.id}"
								class="inline-flex items-center justify-center gap-2 rounded-lg w-full py-2.5 text-sm font-semibold bg-white text-zinc-950 hover:bg-zinc-200 transition-colors"
							>
								进入赛事主页
								<ArrowRight size={15} class="shrink-0" aria-hidden="true" />
							</a>
						</div>
					{:else}
						<div class="p-8 flex flex-col items-center justify-center gap-3 text-center">
							<div class="w-12 h-12 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center">
								<Trophy size={24} class="text-zinc-500" aria-hidden="true" />
							</div>
							<p class="text-sm font-medium text-zinc-400">当前暂无公开赛事</p>
							<a href="/tournaments" class="rounded-lg text-xs font-semibold px-4 py-2 bg-white text-zinc-950 hover:bg-zinc-200 transition-colors">
								前往发现页 →
							</a>
						</div>
					{/if}
				</div>
			{/if}
		</div>
	</div>
</section>

<!-- Tournament List -->
<section id="tournaments" class="px-4 md:px-8 lg:px-16 py-10 md:py-14">
	<div class="max-w-7xl mx-auto">
		<!-- 标题行 -->
		<div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
			<div>
				<h2 class="font-bold text-2xl md:text-3xl tracking-tight text-zinc-950">全部赛事</h2>
				{#if allTournaments.length > 0}
					<p class="text-sm text-zinc-500 mt-1 tabular-nums">
						{currentStatus
							? `筛选后 ${visibleTournaments.length} 场赛事`
							: `共 ${allTournaments.length} 场赛事`}
					</p>
				{/if}
			</div>
			<!-- 现代分段胶囊筛选 -->
			<div class="inline-flex bg-zinc-200/70 p-1 rounded-xl w-fit" role="tablist" aria-label="赛事状态筛选">
				{#each filters as f}
					{#if f.href}
						<a
							href={f.href}
							class={cn(
								'px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all duration-150 inline-flex items-center gap-1 whitespace-nowrap',
								currentStatus === f.value
									? 'bg-white text-zinc-950 shadow-xs font-semibold'
									: 'text-zinc-600 hover:text-zinc-950'
							)}
						>
							{f.label}
							<ArrowRight size={12} class="shrink-0 opacity-60" aria-hidden="true" />
						</a>
					{:else}
						<button
							role="tab"
							aria-selected={currentStatus === f.value}
							onclick={() => setFilter(f.value)}
							class={cn(
								'px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-all duration-150 whitespace-nowrap',
								currentStatus === f.value
									? 'bg-white text-zinc-950 shadow-xs font-semibold'
									: 'text-zinc-600 hover:text-zinc-950'
							)}
						>
							{f.label}
						</button>
					{/if}
				{/each}
			</div>
		</div>

		{#if visibleTournaments.length === 0}
			<div class="py-12">
				<EmptyState
					icon={Trophy}
					title="暂无赛事"
					description="请前往管理后台创建，或去发现页浏览公开赛事"
				/>
			</div>
		{:else}
			<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
				{#each overview as t, i (t.id)}
					<TournamentCard tournament={t} variant="home" delay={i * 40} />
				{/each}
			</div>
			{#if allTournaments.length > 6}
				<div class="mt-8 text-center">
					<a
						href="/tournaments"
						class="inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-5 py-2.5 text-sm font-semibold text-zinc-900 shadow-xs hover:bg-zinc-50 hover:border-zinc-400 transition-all"
					>
						查看全部赛事
						<ArrowRight size={14} aria-hidden="true" />
					</a>
				</div>
			{/if}
		{/if}
	</div>
</section>
