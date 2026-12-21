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

<!-- Hero: 瑞士编辑部白底头版 -->
<section class="bg-white border-b-2 border-black px-4 md:px-8 lg:px-16 pt-6 pb-12 md:pt-8 md:pb-16">
	<div class="max-w-7xl mx-auto">
		<!-- 顶部精密等宽索引条 -->
		<div class="flex flex-wrap items-center justify-between gap-3 pb-4 mb-8 md:mb-10 border-b border-neutral-200 font-mono text-[11px] uppercase tracking-[0.12em] text-neutral-500">
			<span class="inline-flex items-center gap-2">
				<span class="w-1.5 h-1.5 bg-accent shrink-0" aria-hidden="true"></span>
				TOURNIX // 电竞赛事编排平台
			</span>
			<div class="flex items-center gap-5 tabular-nums">
				<span>公开 <strong class="text-black font-semibold">{allTournaments.length}</strong></span>
				<span>进行中 <strong class="text-accent font-semibold">{ongoingCount}</strong></span>
				<span>报名中 <strong class="text-black font-semibold">{openCount}</strong></span>
			</div>
		</div>

		<div class="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-8 lg:gap-14 items-center">
			<!-- 左侧：标题 + 说明 + 克制 CTA -->
			<div>
				<h1 class="font-black text-4xl md:text-6xl leading-[1.08] tracking-[-0.035em] text-black mb-5">
					电竞赛事<br />管理平台
				</h1>
				<p class="text-sm md:text-base text-neutral-600 max-w-lg leading-relaxed mb-8">
					创建和管理你的电竞赛事。支持单败淘汰、双败淘汰、循环联赛与瑞士轮四种赛制，内置签到排种与 OBS 实时直播挂件。
				</p>

				<div class="flex flex-wrap items-center gap-3">
					<a
						href="#tournaments"
						class="inline-flex items-center justify-center gap-2 min-h-11 px-6 text-sm font-semibold border border-black bg-black text-white hover:bg-accent hover:border-accent transition-colors duration-150"
					>
						浏览赛事
						<ArrowRight size={15} class="shrink-0" aria-hidden="true" />
					</a>
					<a
						href="/tournaments"
						class="inline-flex items-center justify-center gap-2 min-h-11 px-6 text-sm font-semibold border border-neutral-300 bg-white text-black hover:border-black transition-colors duration-150"
					>
						发现赛事
					</a>
					<a
						href="/tournaments/archived"
						class="inline-flex items-center justify-center min-h-11 px-3 text-xs font-semibold uppercase tracking-[0.08em] text-neutral-500 hover:text-black transition-colors duration-150"
					>
						历史归档 →
					</a>
				</div>
			</div>

			<!-- 右侧：封面轮播 / Live Snapshot -->
			<div
				class="relative border border-black bg-white"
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
				<a href="/tournaments/{carouselItem.id}" class="block relative h-56 md:h-72 overflow-hidden group">
				{#key carouselIndex}
					{#if carouselCover && !failedCovers[carouselItem.id]}
						<img src={carouselCover} alt={carouselItem.name} onerror={() => (failedCovers = { ...failedCovers, [carouselItem.id]: true })} class="w-full h-full object-cover transition-opacity duration-150 group-hover:opacity-90" transition:fade={{ duration: reducedMotion() ? 0 : 300 }} />
					{:else}
						<div class="w-full h-full flex items-center justify-center bg-neutral-950 text-white" style="background-image: linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px); background-size: 20px 20px;" transition:fade={{ duration: reducedMotion() ? 0 : 300 }}>
							<Trophy size={64} class="text-white/25" aria-hidden="true" />
						</div>
					{/if}
				{/key}
					<div class="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" aria-hidden="true"></div>
					<div class="absolute bottom-0 left-0 right-0 p-4 md:p-5">
						<div class="flex items-center gap-2 mb-1.5">
							<StatusBadge status={carouselItem.status} class="bg-black text-white" />
							<span class="text-[10px] font-bold text-white/80 uppercase tracking-widest">{FORMAT_MAP[carouselItem.format] ?? carouselItem.format}</span>
							{#if (carouselItem.entryFee ?? 0) > 0}
								<span class="text-[10px] font-black bg-accent text-white px-1.5 py-0.5 shrink-0">报名费 ¥{carouselItem.entryFee}</span>
							{/if}
						</div>
						<h3 class="font-black text-xl md:text-2xl tracking-tight text-white truncate">{carouselItem.name}</h3>
						{#if carouselItem.game}
							<p class="text-xs font-bold text-white/70 mt-0.5">{carouselItem.game}</p>
						{/if}
					</div>
				</a>
				{#if carouselItems.length > 1}
					{#if !reducedMotion()}
						<button
							type="button"
							onclick={() => (carouselPlaying ? pauseCarousel() : resumeCarousel())}
							class="absolute top-2 right-2 w-11 h-11 flex items-center justify-center border border-white/60 bg-black/50 text-white hover:bg-black transition-colors duration-150 press"
							aria-label={carouselPlaying ? '暂停自动播放' : '继续自动播放'}
							aria-pressed={!carouselPlaying}
						>
							{#if carouselPlaying}
								<Pause size={16} class="shrink-0" aria-hidden="true" />
							{:else}
								<Play size={16} class="shrink-0" aria-hidden="true" />
							{/if}
						</button>
					{/if}
					<button
						type="button"
						onclick={carouselPrev}
						onkeydown={onCarouselKeydown}
						class="absolute left-2 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center border border-white/60 bg-black/50 text-white hover:bg-black transition-colors duration-150 press"
						aria-label="上一张"
					>
						<ChevronLeft size={18} class="shrink-0" aria-hidden="true" />
					</button>
					<button
						type="button"
						onclick={carouselNext}
						onkeydown={onCarouselKeydown}
						class="absolute right-2 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center border border-white/60 bg-black/50 text-white hover:bg-black transition-colors duration-150 press"
						aria-label="下一张"
					>
						<ChevronRight size={18} class="shrink-0" aria-hidden="true" />
					</button>
					<div class="absolute bottom-2.5 right-3 flex gap-1.5" role="tablist" aria-label="轮播分页">
						{#each carouselItems as _, i}
							<button
								type="button"
								role="tab"
								aria-selected={i === carouselIndex}
								aria-label={`第 ${i + 1} 张，共 ${carouselItems.length} 张`}
								tabindex={i === carouselIndex ? 0 : -1}
								onclick={() => carouselGo(i)}
								onkeydown={onCarouselKeydown}
								class={cn('h-11 w-11 flex items-center justify-center transition-colors duration-150', i === carouselIndex ? 'text-white' : 'text-white/30 hover:text-white/60')}
							>
								<span class={cn('block w-2 h-2 border border-white', i === carouselIndex ? 'bg-white' : 'bg-white/30')} aria-hidden="true"></span>
							</button>
						{/each}
					</div>
				{/if}
			{:else}
				<div class="flex flex-col bg-white">
					<div class="flex items-center justify-between bg-black text-white px-4 py-2.5">
						<span class="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-widest">
							<span class="inline-block w-2 h-2 bg-accent status-dot" aria-hidden="true"></span>
							Live Snapshot
						</span>
						<span class="text-[10px] font-bold uppercase tracking-widest text-white/50">Tournix</span>
					</div>
					<div class="grid grid-cols-3 border-b-2 border-black divide-x divide-black">
						<div class="px-4 py-4">
							<div class="text-2xl md:text-3xl font-black text-black tabular-nums leading-none">{allTournaments.length}</div>
							<div class="text-[11px] font-bold text-neutral-500 mt-1.5">公开赛事</div>
						</div>
						<div class="px-4 py-4">
							<div class="text-2xl md:text-3xl font-black text-accent tabular-nums leading-none">{ongoingCount}</div>
							<div class="text-[11px] font-bold text-neutral-500 mt-1.5">进行中</div>
						</div>
						<div class="px-4 py-4">
							<div class="text-2xl md:text-3xl font-black text-black tabular-nums leading-none">{openCount}</div>
							<div class="text-[11px] font-bold text-neutral-500 mt-1.5">报名中</div>
						</div>
					</div>
					{#if featuredTournament}
						<div class="p-5 flex flex-col justify-between gap-4 bg-neutral-50">
							<div>
								<div class="flex items-center gap-2 mb-2">
									<StatusBadge status={featuredTournament.status} />
									<span class="text-xs font-bold text-neutral-500">{FORMAT_MAP[featuredTournament.format] ?? featuredTournament.format}</span>
									{#if featuredTournament.maxTeams}
										<span class="text-xs font-bold text-neutral-400 tabular-nums ml-auto">{featuredTournament.maxTeams} 队规模</span>
									{/if}
								</div>
								<h3 class="font-black text-xl md:text-2xl tracking-tight text-black truncate">{featuredTournament.name}</h3>
								<p class="text-xs font-bold text-neutral-500 mt-1">{featuredTournament.game || '综合电竞赛事'}</p>
							</div>
							<a
								href="/tournaments/{featuredTournament.id}"
								class="inline-flex items-center justify-center gap-2 w-full py-2.5 text-sm font-black bg-black text-white border-2 border-black hover:bg-accent hover:border-accent transition-colors duration-150"
							>
								查看焦点赛事
								<ArrowRight size={15} class="shrink-0" aria-hidden="true" />
							</a>
						</div>
					{:else}
						<div class="p-6 flex flex-col items-center justify-center gap-3 text-center bg-neutral-50">
							<Trophy size={40} class="text-neutral-300" aria-hidden="true" />
							<p class="text-sm font-bold text-neutral-500">当前暂无公开赛事</p>
							<a href="/tournaments" class="text-xs font-black border-2 border-black px-4 py-2 bg-black text-white hover:bg-accent hover:border-accent transition-colors duration-150">
								前往发现页 →
							</a>
						</div>
					{/if}
				</div>
			{/if}
			</div>
		</div>
	</div>
</section>

<!-- Tournament List -->
<section id="tournaments" class="px-4 md:px-8 lg:px-16 py-10 md:py-14">
	<div class="max-w-7xl mx-auto">
		<!-- 标题行 -->
		<div class="flex items-end justify-between gap-4 pb-4 border-b border-black mb-6 flex-wrap">
			<div>
				<div class="flex items-center gap-2 mb-1">
					<span class="w-1.5 h-1.5 bg-accent shrink-0" aria-hidden="true"></span>
					<span class="font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-500">Index</span>
				</div>
				<h2 class="font-black text-2xl tracking-[-0.03em] text-black">全部赛事</h2>
			</div>
			<div class="flex items-center gap-5 font-mono text-xs text-neutral-500">
				{#if allTournaments.length > 0}
					<span class="tabular-nums">
						{currentStatus
							? `${visibleTournaments.length} 场匹配`
							: `共 ${allTournaments.length} 场`}
					</span>
				{/if}
				<a href="/tournaments" class="font-sans font-semibold text-black hover:text-accent transition-colors inline-flex items-center gap-1">
					全部目录 <ArrowRight size={12} aria-hidden="true" />
				</a>
			</div>
		</div>

		<!-- Filter -->
		<div class="flex flex-wrap gap-0 mb-7 border border-black bg-white w-fit" role="tablist" aria-label="赛事状态筛选">
			{#each filters as f, i}
				{#if f.href}
					<a
						href={f.href}
						class={cn(
							'px-5 py-2 text-xs font-semibold tracking-wide transition-colors duration-150 inline-flex items-center justify-center gap-1',
							i > 0 ? 'border-l border-neutral-300' : '',
							currentStatus === f.value
								? 'bg-black text-white'
								: 'bg-white text-neutral-700 hover:text-black hover:bg-neutral-50'
						)}
					>
						{f.label}
						<ArrowRight size={11} class="shrink-0" aria-hidden="true" />
					</a>
				{:else}
					<button
						role="tab"
						aria-selected={currentStatus === f.value}
						onclick={() => setFilter(f.value)}
						class={cn(
							'px-5 py-2 text-xs font-semibold tracking-wide transition-colors duration-150',
							i > 0 ? 'border-l border-neutral-300' : '',
							currentStatus === f.value
								? 'bg-black text-white'
								: 'bg-white text-neutral-700 hover:text-black hover:bg-neutral-50'
						)}
					>
						{f.label}
					</button>
				{/if}
			{/each}
		</div>

		{#if visibleTournaments.length === 0}
			<EmptyState
				icon={Trophy}
				title="暂无赛事"
				description="请前往管理后台创建，或去发现页浏览公开赛事"
			/>
		{:else}
			<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
				{#each overview as t, i (t.id)}
					<TournamentCard tournament={t} variant="home" delay={i * 40} />
				{/each}
			</div>
		{/if}
	</div>
</section>
