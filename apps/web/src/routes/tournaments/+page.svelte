<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Index as FlexIndex } from 'flexsearch';
	import Input from '$lib/components/Input.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import { FORMAT_MAP } from '$lib/constants/tournament';
	import { Search, ArrowRight, ChevronLeft, ChevronRight, X } from 'lucide-svelte';
	import TournamentCard from '$lib/components/TournamentCard.svelte';
	import HeroHeader from '$lib/components/HeroHeader.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const all = $derived((data.tournaments ?? []) as any[]);
	const total = $derived(data.total ?? 0);

	// ---- flexsearch 索引（客户端即时搜索，与首页一致）----
	let searchIndex: FlexIndex | null = null;
	onMount(() => {
		const idx = new FlexIndex({ tokenize: 'full', context: true });
		for (const t of all) {
			idx.add(t.id, `${t.name} ${t.game ?? ''} ${FORMAT_MAP[t.format] ?? t.format ?? ''}`);
		}
		searchIndex = idx;
	});

	// ---- 搜索/筛选状态（URL 为唯一状态源：可分享/收藏/刷新保留）----
	const sp = $derived(page.url.searchParams);
	const searchQ = $derived(sp.get('q') ?? '');
	const searchStatus = $derived(sp.get('status') ?? '');
	const searchFormat = $derived(sp.get('format') ?? '');
	const searchFee = $derived(sp.get('fee') ?? '');
	const pageNum = $derived(Math.max(1, Number(sp.get('page')) || 1));
	const PER_PAGE = 12;

	/** 本地输入缓冲（支持 250ms 防抖即时搜索，回车/点击按钮立即应用） */
	let qInput = $state(untrack(() => searchQ));
	let searchDebounce: ReturnType<typeof setTimeout> | undefined;
	$effect(() => { qInput = searchQ; });

	/** 更新 URL 查询参数（触发 load 重跑，深链接保留） */
	function updateQuery(
		patch: Record<string, string>,
		resetPage = false,
		navOpts?: { replaceState?: boolean; keepFocus?: boolean; noScroll?: boolean }
	) {
		const url = new URL(page.url);
		for (const [k, v] of Object.entries(patch)) {
			if (v) url.searchParams.set(k, v);
			else url.searchParams.delete(k);
		}
		if (resetPage) url.searchParams.delete('page');
		goto(url.pathname + url.search, navOpts);
	}
	function onSearchInput() {
		clearTimeout(searchDebounce);
		searchDebounce = setTimeout(() => {
			updateQuery({ q: qInput.trim() }, true, { replaceState: true, keepFocus: true, noScroll: true });
		}, 250);
	}
	function applySearch() {
		clearTimeout(searchDebounce);
		updateQuery({ q: qInput.trim() }, true);
	}
	function clearSearch() {
		clearTimeout(searchDebounce);
		qInput = '';
		updateQuery({ q: '' }, true, { replaceState: true, keepFocus: true, noScroll: true });
	}
	$effect(() => {
		return () => clearTimeout(searchDebounce);
	});
	function applyFilter(kind: 'status' | 'format' | 'fee', v: string) {
		updateQuery({ [kind]: v }, true);
	}
	function goPage(p: number) {
		const total = totalPages;
		updateQuery({ page: String(Math.max(1, Math.min(p, total))) });
	}

	const STATUS_OPTIONS = [
		{ value: '', label: '全部' },
		{ value: 'draft', label: '报名中' },
		{ value: 'ongoing', label: '进行中' },
	];
	const FORMAT_OPTIONS = [
		{ value: '', label: '全部' },
		{ value: 'single_elim', label: '单败淘汰' },
		{ value: 'double_elim', label: '双败淘汰' },
		{ value: 'round_robin', label: '循环联赛' },
		{ value: 'swiss', label: '瑞士轮' },
	];
	const FEE_OPTIONS = [
		{ value: '', label: '全部' },
		{ value: 'free', label: '免费' },
		{ value: 'paid', label: '付费' },
	];

	// ---- 客户端过滤（搜索词 + 筛选组合）----
	const filtered = $derived.by(() => {
		let list = all;
		if (searchStatus) list = list.filter((t) => t.status === searchStatus);
		if (searchFormat) list = list.filter((t) => t.format === searchFormat);
		if (searchFee === 'free') list = list.filter((t) => (t.entryFee ?? 0) <= 0);
		if (searchFee === 'paid') list = list.filter((t) => (t.entryFee ?? 0) > 0);
		if (searchQ.trim() && searchIndex) {
			const ids = searchIndex.search(searchQ.trim(), { limit: 100 }) as string[];
			const idSet = new Set(ids);
			list = list.filter((t) => idSet.has(t.id));
		} else if (searchQ.trim() && !searchIndex) {
			// 索引未就绪（SSR/首帧）：退化为名称包含匹配
			const q = searchQ.trim().toLowerCase();
			list = list.filter((t) => (t.name ?? '').toLowerCase().includes(q) || (t.game ?? '').toLowerCase().includes(q));
		}
		return list;
	});

	const totalPages = $derived(Math.max(1, Math.ceil(filtered.length / PER_PAGE)));
	/** 搜索/筛选生效中时显示过渡状态，避免空结果误报 */
	const isSearchPending = $derived(
		(searchQ || searchStatus || searchFormat || searchFee) && searchQ !== qInput,
	);
	/** goPage 越界保护：URL 兜底 clamp 到实际区间 */
	const clampedPage = $derived(Math.min(pageNum, totalPages));
	const paged = $derived(filtered.slice((clampedPage - 1) * PER_PAGE, clampedPage * PER_PAGE));

	function clearFilters() {
		qInput = '';
		updateQuery({ q: '', status: '', format: '', fee: '' }, true);
	}
	$effect(() => {
		if (clampedPage !== pageNum) updateQuery({ page: String(clampedPage) });
	});
</script>

<svelte:head>
	<title>发现赛事 — Tournix</title>
	<meta name="description" content="浏览 Tournix 上的公开电竞赛事：单败淘汰、双败淘汰、循环联赛、瑞士轮。搜索赛事、查看赛程与报名。" />
</svelte:head>

<div class="max-w-7xl mx-auto px-4 md:px-8 lg:px-16 py-8 md:py-12 animate-enter">
	<!-- 标题栏（公共组件） -->
	<HeroHeader title="发现赛事" en="Discover" badge="Discover" subtitle="搜索名称或游戏，按状态、赛制、费用筛选" />

	<!-- 结果状态 -->
	<p class="text-xs font-bold text-neutral-500 mb-4 tabular-nums" role="status" aria-live="polite">
		{#if isSearchPending}
			正在筛选…
		{:else}
			共 {total} 场公开赛事 · 匹配 {filtered.length} 场{filtered.length > 0 ? ` · 第 ${clampedPage} / ${totalPages} 页` : ''}
		{/if}
	</p>

	<!-- 搜索 + 筛选 -->
	<div class="border-2 border-black bg-white p-4 mb-6 space-y-3">
		<div class="flex border-2 border-black bg-white focus-within:border-accent transition-colors duration-150">
			<div class="relative flex-1 min-w-0">
				<input
					id="discover-q"
					type="text"
					inputmode="search"
					bind:value={qInput}
					oninput={onSearchInput}
					onkeydown={(e: KeyboardEvent) => e.key === 'Enter' && applySearch()}
					placeholder="搜索赛事名称、游戏或赛制..."
					aria-label="搜索赛事名称或游戏"
					class="w-full h-11 bg-transparent font-sans px-3.5 pr-10 text-sm text-black placeholder:text-neutral-400 focus:outline-none"
				/>
				{#if qInput}
					<button
						type="button"
						onclick={clearSearch}
						aria-label="清空搜索词"
						class="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 inline-flex items-center justify-center text-neutral-400 hover:text-black transition-colors duration-150"
					>
						<X size={14} class="shrink-0" aria-hidden="true" />
					</button>
				{/if}
			</div>
			<button type="button" onclick={applySearch} class="bg-black text-white px-5 h-11 text-sm font-black border-l-2 border-black hover:bg-accent transition-colors duration-150 inline-flex items-center gap-1.5 shrink-0">
				<Search size={14} class="shrink-0" aria-hidden="true" />
				搜索
			</button>
		</div>
		<div class="flex flex-wrap gap-x-5 gap-y-2.5 items-center">
			<div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="按状态筛选">
				<span class="text-xs font-black uppercase tracking-widest text-neutral-400 mr-0.5">状态</span>
				{#each STATUS_OPTIONS as o}
					<button
						type="button"
						aria-pressed={searchStatus === o.value}
						onclick={() => applyFilter('status', o.value)}
						class="px-2.5 py-1 text-xs font-bold border transition-colors duration-150 whitespace-nowrap {searchStatus === o.value ? 'bg-black text-white border-black' : 'bg-white text-black border-black/25 hover:border-black hover:bg-neutral-100'}"
					>{o.label}</button>
				{/each}
			</div>
			<div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="按赛制筛选">
				<span class="text-xs font-black uppercase tracking-widest text-neutral-400 mr-0.5">赛制</span>
				{#each FORMAT_OPTIONS as o}
					<button
						type="button"
						aria-pressed={searchFormat === o.value}
						onclick={() => applyFilter('format', o.value)}
						class="px-2.5 py-1 text-xs font-bold border transition-colors duration-150 whitespace-nowrap {searchFormat === o.value ? 'bg-black text-white border-black' : 'bg-white text-black border-black/25 hover:border-black hover:bg-neutral-100'}"
					>{o.label}</button>
				{/each}
			</div>
			<div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="按费用筛选">
				<span class="text-xs font-black uppercase tracking-widest text-neutral-400 mr-0.5">费用</span>
				{#each FEE_OPTIONS as o}
					<button
						type="button"
						aria-pressed={searchFee === o.value}
						onclick={() => applyFilter('fee', o.value)}
						class="px-2.5 py-1 text-xs font-bold border transition-colors duration-150 whitespace-nowrap {searchFee === o.value ? 'bg-black text-white border-black' : 'bg-white text-black border-black/25 hover:border-black hover:bg-neutral-100'}"
					>{o.label}</button>
				{/each}
			</div>
			<div class="flex items-center gap-3 ml-auto">
				<a href="/tournaments/archived" class="text-xs font-bold text-black border-b border-black hover:text-accent hover:border-accent transition-colors duration-150 inline-flex items-center gap-1 whitespace-nowrap">已结束赛事 <ArrowRight size={11} class="shrink-0" aria-hidden="true" /></a>
				{#if (searchQ || searchStatus || searchFormat || searchFee)}
					<button type="button" onclick={clearFilters} class="text-xs font-bold text-accent border-b border-accent hover:opacity-70 transition-opacity duration-150 whitespace-nowrap">清除筛选</button>
				{/if}
			</div>
		</div>
	</div>

	<!-- 赛事网格 -->
	{#if isSearchPending}
		<EmptyState
			icon={Search}
			title="正在筛选…"
			description="正在按当前条件查找赛事"
		/>
	{:else if paged.length === 0}
		<EmptyState
			icon={Search}
			title="没有找到赛事"
			description="换个关键词或清除筛选条件试试"
		>
			{#if searchQ || searchStatus || searchFormat || searchFee}
				<button type="button" onclick={clearFilters} class="mt-4 inline-flex items-center gap-1.5 text-sm font-black border-2 border-black bg-black text-white px-4 py-2 hover:bg-accent hover:border-accent transition-colors duration-150">
					<X size={14} class="shrink-0" aria-hidden="true" />
					清除筛选
				</button>
			{/if}
		</EmptyState>
	{:else}
		<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
			{#each paged as item (item.id)}
				<TournamentCard tournament={item} variant="discover" />
			{/each}
		</div>

		<!-- 分页 -->
		{#if totalPages > 1}
			<nav class="flex items-center justify-center gap-2 mt-8" aria-label="分页">
				<button type="button" onclick={() => goPage(clampedPage - 1)} disabled={clampedPage <= 1} class="border border-black px-3 py-1.5 min-h-[44px] min-w-[44px] text-sm font-bold bg-white hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1">
					<ChevronLeft size={14} class="shrink-0" aria-hidden="true" />上一页
				</button>
				<span class="text-sm font-black tabular-nums px-2" aria-current="page">第 {clampedPage} / {totalPages} 页</span>
				<button type="button" onclick={() => goPage(clampedPage + 1)} disabled={clampedPage >= totalPages} class="border border-black px-3 py-1.5 min-h-[44px] min-w-[44px] text-sm font-bold bg-white hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1">
					下一页<ChevronRight size={14} class="shrink-0" aria-hidden="true" />
				</button>
			</nav>
		{/if}
	{/if}
</div>
