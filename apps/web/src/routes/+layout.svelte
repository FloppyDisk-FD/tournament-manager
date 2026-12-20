<script lang="ts">
	import '../app.css';
	import { onMount } from 'svelte';
	import { Trophy, LayoutDashboard, LogOut, Bell, User, LayoutGrid, Menu, X, Compass, Users, Archive } from 'lucide-svelte';
	import { api } from '$lib/api/client';
	import { getUser, logout, initAuth, isAuthReady } from '$lib/stores/auth.svelte';
	import Toast from '$lib/components/Toast.svelte';
	import CookieConsent from '$lib/components/CookieConsent.svelte';
	import { success, error, info } from '$lib/stores/toast.svelte';
	import { isPushSupported, getPushSubscription, enablePush, disablePush } from '$lib/push';
	import { beforeNavigate, afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { detectLang, setLang, translate, type Lang, type TKey } from '$lib/stores/i18n.svelte';

	let { children } = $props();

	const pathname = $derived(page.url.pathname);
	const isOverlay = $derived(pathname.startsWith('/overlay/'));
	function isNavActive(href: string): boolean {
		if (href === '/tournaments') {
			return pathname === '/tournaments' || (pathname.startsWith('/tournaments/') && !pathname.startsWith('/tournaments/archived'));
		}
		return pathname === href || pathname.startsWith(href + '/');
	}

	// 多语言
	let lang = $state<Lang>(detectLang());
	function t(key: TKey) { return translate(key, lang); }
	function toggleLang() { lang = lang === 'zh' ? 'en' : 'zh'; setLang(lang); }

	// 顶部导航进度条（瑞士风格：2px 红色细线）
	let navigating = $state(false);
	let navTimer: ReturnType<typeof setTimeout> | undefined;
	beforeNavigate(() => {
		navigating = true;
		clearTimeout(navTimer);
		// 导航时收起菜单与通知面板
		mobileOpen = false;
		notifOpen = false;
	});
	afterNavigate(() => {
		navTimer = setTimeout(() => (navigating = false), 250);
	});

	// 通知中心
	let notifOpen = $state(false);
	let notifications = $state<any[]>([]);
	let unread = $state(0);
	let notifLoaded = $state(false);
	let notifError = $state(false);

	// 移动端导航菜单
	let mobileOpen = $state(false);

	// 导航链接权限（角色来自本地 users 表，经 /auth/me 映射）
	const canDashboard = $derived(!!(getUser()?.role && getUser()?.role !== 'tournament_manager'));
	const canAdmin = $derived(getUser()?.role === 'admin' || getUser()?.role === 'tournament_manager');

	async function loadNotifications() {
		try {
			const [list, count] = await Promise.all([
				api.get<any[]>('/notifications'),
				api.get<{ count: number }>('/notifications/unread-count'),
			]);
			notifications = Array.isArray(list) ? list : [];
			unread = count?.count ?? 0;
			notifLoaded = true;
			notifError = false;
		} catch {
			notifError = true;
		}
	}

	async function markAllRead() {
		try {
			await api.post('/notifications/read-all');
			notifications = notifications.map((n) => ({ ...n, read: true }));
			unread = 0;
		} catch { /* ignore */ }
	}

	function toggleNotifs() {
		if (notifOpen) {
			closeNotifs();
		} else {
			if (notifications.length === 0 && !notifLoaded) loadNotifications();
			notifOpen = true;
			// 打开后把焦点移入面板，键盘用户可直接浏览
			requestAnimationFrame(() => {
				document.getElementById('notif-panel')?.focus();
			});
		}
	}

	function closeNotifs(returnFocus = false) {
		if (!notifOpen) return;
		notifOpen = false;
		// Escape 关闭时把焦点归还给触发按钮；点击外部时不劫持用户的点击
		if (returnFocus) document.getElementById('notif-trigger')?.focus();
	}

	function formatTime(iso?: string): string {
		if (!iso) return '';
		const t = new Date(iso).getTime();
		if (Number.isNaN(t)) return '';
		const diff = Date.now() - t;
		if (diff < 60_000) return '刚刚';
		if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
		if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
		const d = new Date(t);
		return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
	}

	// 系统通知（Web Push）
	let pushSupported = $state(false);
	let pushEnabled = $state(false);
	let pushToggling = $state(false);

	async function initPush() {
		if (!isPushSupported()) return;
		pushSupported = true;
		pushEnabled = !!(await getPushSubscription());
	}

	async function togglePush() {
		if (pushToggling) return;
		pushToggling = true;
		try {
			if (pushEnabled) {
				await disablePush();
				pushEnabled = false;
				info('已关闭系统通知');
			} else {
				const ok = await enablePush();
				if (ok) {
					pushEnabled = true;
					success('系统通知已开启');
				} else {
					error('无法开启：浏览器未授权或服务端未配置 VAPID');
				}
			}
		} finally {
			pushToggling = false;
		}
	}

	onMount(() => {
		if (isOverlay) return;
		// 解析 Neon 会话 → 本地映射用户（未登录静默返回 null）
		initAuth().then((user) => {
			if (user) {
				loadNotifications();
				initPush();
			}
		});
		// 前端错误上报（生产监控）：捕获未处理错误 → POST /api/v1/monitor/errors
		const reportError = (message: string, stack?: string) => {
			try {
				fetch('/api/v1/monitor/errors', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					credentials: 'include',
					body: JSON.stringify({ message, stack, url: window.location.href }),
				}).catch(() => {});
			} catch { /* 上报失败忽略 */ }
		};
		const onWindowError = (e: ErrorEvent) => reportError(e.message, e.error?.stack);
		const onRejection = (e: PromiseRejectionEvent) => reportError('Unhandled promise rejection', String(e.reason));
		window.addEventListener('error', onWindowError);
		window.addEventListener('unhandledrejection', onRejection);

		// 通知面板：Escape 关闭 + 点击外部关闭（含移动端菜单）
		const onKeydown = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				if (notifOpen) closeNotifs(true);
				if (mobileOpen) mobileOpen = false;
			}
		};
		// 焦点进入后由对话框自身管理焦点；菜单打开时锁定内容为交互目标
		const onPointerDown = (e: PointerEvent) => {
			const t = e.target as HTMLElement | null;
			if (!t) return;
			if (notifOpen) {
				const panel = document.getElementById('notif-panel');
				const trigger = document.getElementById('notif-trigger');
				if (panel && !panel.contains(t) && trigger && !trigger.contains(t)) closeNotifs();
			}
			if (mobileOpen) {
				const menu = document.getElementById('mobile-menu');
				const trigger = document.getElementById('mobile-trigger');
				if (menu && !menu.contains(t) && trigger && !trigger.contains(t)) mobileOpen = false;
			}
		};
		window.addEventListener('keydown', onKeydown);
		window.addEventListener('pointerdown', onPointerDown);

		return () => {
			window.removeEventListener('error', onWindowError);
			window.removeEventListener('unhandledrejection', onRejection);
			window.removeEventListener('keydown', onKeydown);
			window.removeEventListener('pointerdown', onPointerDown);
		};
	});

	// OBS 直播挂件路由保持完全透明背景
	$effect(() => {
		if (!isOverlay || typeof document === 'undefined') return;
		const prevHtmlBg = document.documentElement.style.background;
		const prevBodyBg = document.body.style.background;
		document.documentElement.style.background = 'transparent';
		document.body.style.background = 'transparent';
		return () => {
			document.documentElement.style.background = prevHtmlBg;
			document.body.style.background = prevBodyBg;
		};
	});
</script>

{#if isOverlay}
	{@render children()}
{:else}
<div class="min-h-screen flex flex-col">
	{#if navigating}
		<div class="fixed top-0 left-0 right-0 h-0.5 bg-accent z-[100]" aria-hidden="true">
			<div class="h-full w-1/3 bg-accent progress-slide"></div>
		</div>
	{/if}
	<a href="#main-content" class="skip-link">跳到主内容</a>
	<nav class="bg-black/90 backdrop-blur-md border-b-2 border-black px-4 md:px-8 h-14 flex items-center justify-between sticky top-0 z-50" aria-label="主导航">
		<div class="flex items-center gap-6 min-w-0">
			<a href="/" class="font-black text-lg md:text-xl tracking-tight text-white press inline-flex items-center gap-2 shrink-0" aria-label="返回首页">
				<Trophy size={20} strokeWidth={2} class="shrink-0" aria-hidden="true" />
				Tournix
			</a>
			<div class="hidden md:flex items-center gap-5">
				<a
					href="/tournaments"
					aria-current={isNavActive('/tournaments') ? 'page' : undefined}
					class="py-1.5 text-sm font-bold border-b-2 transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap {isNavActive('/tournaments') ? 'text-white border-accent' : 'text-white/75 border-transparent hover:text-white'}"
				>
					<Compass size={14} class="shrink-0" aria-hidden="true" />
					发现赛事
				</a>
				<a
					href="/teams"
					aria-current={isNavActive('/teams') ? 'page' : undefined}
					class="py-1.5 text-sm font-bold border-b-2 transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap {isNavActive('/teams') ? 'text-white border-accent' : 'text-white/75 border-transparent hover:text-white'}"
				>
					<Users size={14} class="shrink-0" aria-hidden="true" />
					队伍库
				</a>
				<a
					href="/tournaments/archived"
					aria-current={isNavActive('/tournaments/archived') ? 'page' : undefined}
					class="py-1.5 text-sm font-bold border-b-2 transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap {isNavActive('/tournaments/archived') ? 'text-white border-accent' : 'text-white/75 border-transparent hover:text-white'}"
				>
					<Archive size={14} class="shrink-0" aria-hidden="true" />
					历史归档
				</a>
			</div>
		</div>
		<div class="flex items-center gap-1 md:gap-5">
			{#if !isAuthReady()}
				<div class="hidden md:block w-20 h-7 bg-white/10 animate-pulse" aria-hidden="true"></div>
			{:else if getUser()}
				<div class="relative">
					<button
						id="notif-trigger"
						type="button"
						onclick={toggleNotifs}
						class="relative min-h-11 min-w-11 press text-white inline-flex items-center justify-center"
						aria-label="通知"
						aria-haspopup="dialog"
						aria-expanded={notifOpen}
						aria-controls="notif-panel"
					>
						<Bell size={18} class="shrink-0" aria-hidden="true" />
						{#if unread > 0}
							<span
								class="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-0.5 bg-accent text-white text-[10px] font-black flex items-center justify-center tabular-nums"
								aria-hidden="true"
							>{unread > 99 ? '99+' : unread}</span>
						{/if}
					</button>
					{#if notifOpen}
						<div
							id="notif-panel"
							role="dialog"
							aria-label="通知中心"
							tabindex="-1"
							class="notif-panel absolute right-0 top-full mt-2 z-50 w-80 max-w-[calc(100vw-2rem)] border-2 border-black bg-white"
						>
							<div class="relative overflow-hidden flex items-center justify-between px-3 py-2 bg-black text-white">
								<div class="flex items-center gap-2 relative z-10">
									<span class="inline-block w-1 h-1 bg-accent shrink-0" aria-hidden="true"></span>
									<span class="text-xs font-bold uppercase tracking-widest">通知</span>
									{#if unread > 0}
										<span class="text-[10px] font-black bg-accent text-white px-1.5 py-0.5">{unread}</span>
									{/if}
								</div>
								{#if unread > 0}
									<button onclick={markAllRead} class="min-h-10 inline-flex items-center text-xs font-bold text-white/80 border-b border-white/50 hover:text-white hover:border-white transition-colors duration-150 relative z-10">全部已读</button>
								{/if}
								<span class="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-4xl leading-none font-black uppercase tracking-widest whitespace-nowrap select-none text-white/15"
									style="-webkit-mask-image: linear-gradient(to right, transparent, black); mask-image: linear-gradient(to right, transparent, black)">Notice</span>
							</div>
							<div class="max-h-72 overflow-y-auto">
								{#if notifError && notifications.length === 0}
									<div class="px-3 py-6 text-center" role="alert">
										<p class="text-sm font-bold text-neutral-600 mb-3">通知加载失败</p>
										<button
											type="button"
											onclick={() => {
												notifError = false;
												notifLoaded = false;
												loadNotifications();
											}}
											class="min-h-10 inline-flex items-center justify-center px-4 text-sm font-bold border border-black bg-white text-black hover:bg-neutral-100 transition-colors duration-150"
										>重试</button>
									</div>
								{:else if notifications.length === 0}
									<p class="text-sm text-neutral-500 font-bold text-center py-6">暂无通知</p>
								{:else}
									{#each notifications as n}
										<a
											href={n.link ?? '/admin'}
											onclick={() => (notifOpen = false)}
											class="block px-3 py-2 border-b border-black/20 hover:bg-neutral-50 transition-colors duration-150 {n.read ? 'opacity-60' : ''}"
										>
											<div class="flex items-start justify-between gap-3">
												<div class="flex items-center gap-2 min-w-0">
													<span class="w-1.5 h-1.5 shrink-0 mt-1 {n.read ? 'bg-neutral-300' : 'bg-accent'}" aria-hidden="true"></span>
													<span class="text-sm font-bold truncate">{n.title}</span>
												</div>
												<span class="text-[10px] text-neutral-400 font-bold shrink-0 tabular-nums">{formatTime(n.createdAt)}</span>
											</div>
											<p class="text-xs text-neutral-500 mt-1 ml-3.5 line-clamp-2 leading-relaxed">{n.message}</p>
										</a>
									{/each}
								{/if}
							</div>
							<div class="border-t border-black px-3 py-2.5 flex items-center justify-between gap-3 bg-neutral-50">
								<div class="min-w-0">
									<p class="text-xs font-bold text-black">系统通知</p>
									<p class="text-[10px] text-neutral-400 font-bold">浏览器桌面推送提醒</p>
								</div>
								{#if !pushSupported}
									<span class="text-[10px] text-neutral-400 font-bold shrink-0">浏览器不支持</span>
								{:else}
									<button
										onclick={togglePush}
										disabled={pushToggling}
										class="min-h-11 inline-flex items-center justify-center text-xs font-bold border border-black px-3 transition-colors duration-150 active:opacity-70 disabled:opacity-50 {pushEnabled ? 'bg-black text-white' : 'bg-white text-black hover:bg-neutral-100'}"
									>
										{pushEnabled ? '已开启' : '开启'}
									</button>
								{/if}
							</div>
						</div>
					{/if}
				</div>
				<a
					href="/profile"
					aria-current={isNavActive('/profile') ? 'page' : undefined}
					class="hidden md:inline-flex py-1.5 text-sm font-bold border-b-2 transition-colors duration-150 items-center gap-1.5 whitespace-nowrap {isNavActive('/profile') ? 'text-white border-accent' : 'text-white/80 border-transparent hover:text-white'}"
				>
					<User size={15} class="shrink-0" aria-hidden="true" />
					{t('nav.profile')}
				</a>
				{#if canDashboard}
					<a
						href="/dashboard"
						aria-current={isNavActive('/dashboard') ? 'page' : undefined}
						class="hidden md:inline-flex py-1.5 text-sm font-bold border-b-2 transition-colors duration-150 items-center gap-1.5 whitespace-nowrap {isNavActive('/dashboard') ? 'text-white border-accent' : 'text-white/80 border-transparent hover:text-white'}"
					>
						<LayoutGrid size={15} class="shrink-0" aria-hidden="true" />
						{t('nav.dashboard')}
					</a>
				{/if}
				{#if canAdmin}
					<a
						href="/admin"
						aria-current={isNavActive('/admin') ? 'page' : undefined}
						class="hidden md:inline-flex py-1.5 text-sm font-bold border-b-2 transition-colors duration-150 items-center gap-1.5 whitespace-nowrap {isNavActive('/admin') ? 'text-white border-accent' : 'text-white/80 border-transparent hover:text-white'}"
					>
						<LayoutDashboard size={15} class="shrink-0" aria-hidden="true" />
						{t('nav.admin')}
					</a>
				{/if}
				<button onclick={logout} class="hidden md:inline-flex py-1.5 text-sm font-bold text-neutral-400 hover:text-accent transition-colors duration-150 press items-center gap-1.5 whitespace-nowrap" aria-label={t('nav.logout')}>
					<LogOut size={15} class="shrink-0" aria-hidden="true" />
					{t('nav.logout')}
				</button>
			{:else}
				<a
					href="/login"
					class="hidden md:inline-flex px-3.5 py-1.5 text-xs font-black bg-white text-black border border-white hover:bg-accent hover:text-white hover:border-accent transition-colors duration-150 items-center gap-1.5 whitespace-nowrap"
				>
					<User size={14} class="shrink-0" aria-hidden="true" />
					{t('nav.login')}
				</a>
			{/if}
			<!-- 移动端菜单（登录与未登录均可展开） -->
			<div class="md:hidden">
				<button
					id="mobile-trigger"
					type="button"
					onclick={() => (mobileOpen = !mobileOpen)}
					class="min-h-11 min-w-11 press text-white inline-flex items-center justify-center"
					aria-expanded={mobileOpen}
					aria-controls="mobile-menu"
					aria-label={mobileOpen ? '关闭菜单' : '打开菜单'}
				>
					{#if mobileOpen}
						<X size={20} class="shrink-0" aria-hidden="true" />
					{:else}
						<Menu size={20} class="shrink-0" aria-hidden="true" />
					{/if}
				</button>
				{#if mobileOpen}
					<div id="mobile-menu" class="absolute left-0 right-0 top-full bg-black border-b-2 border-black shadow-none">
						<div class="px-4 py-2 flex flex-col">
							<a href="/tournaments" onclick={() => (mobileOpen = false)} class="min-h-11 inline-flex items-center gap-2 text-sm font-bold transition-colors duration-150 border-b border-white/10 {isNavActive('/tournaments') ? 'text-accent' : 'text-white hover:text-accent'}">
								<Compass size={15} class="shrink-0" aria-hidden="true" />
								发现赛事
							</a>
							<a href="/teams" onclick={() => (mobileOpen = false)} class="min-h-11 inline-flex items-center gap-2 text-sm font-bold transition-colors duration-150 border-b border-white/10 {isNavActive('/teams') ? 'text-accent' : 'text-white hover:text-accent'}">
								<Users size={15} class="shrink-0" aria-hidden="true" />
								队伍库
							</a>
							<a href="/tournaments/archived" onclick={() => (mobileOpen = false)} class="min-h-11 inline-flex items-center gap-2 text-sm font-bold transition-colors duration-150 border-b border-white/10 {isNavActive('/tournaments/archived') ? 'text-accent' : 'text-white hover:text-accent'}">
								<Archive size={15} class="shrink-0" aria-hidden="true" />
								历史归档
							</a>
							{#if getUser()}
								<a href="/profile" onclick={() => (mobileOpen = false)} class="min-h-11 inline-flex items-center gap-2 text-sm font-bold transition-colors duration-150 border-b border-white/10 {isNavActive('/profile') ? 'text-accent' : 'text-white hover:text-accent'}">
									<User size={15} class="shrink-0" aria-hidden="true" />
									{t('nav.profile')}
								</a>
								{#if canDashboard}
									<a href="/dashboard" onclick={() => (mobileOpen = false)} class="min-h-11 inline-flex items-center gap-2 text-sm font-bold transition-colors duration-150 border-b border-white/10 {isNavActive('/dashboard') ? 'text-accent' : 'text-white hover:text-accent'}">
										<LayoutGrid size={15} class="shrink-0" aria-hidden="true" />
										{t('nav.dashboard')}
									</a>
								{/if}
								{#if canAdmin}
									<a href="/admin" onclick={() => (mobileOpen = false)} class="min-h-11 inline-flex items-center gap-2 text-sm font-bold transition-colors duration-150 border-b border-white/10 {isNavActive('/admin') ? 'text-accent' : 'text-white hover:text-accent'}">
										<LayoutDashboard size={15} class="shrink-0" aria-hidden="true" />
										{t('nav.admin')}
									</a>
								{/if}
								<button type="button" onclick={logout} class="min-h-11 inline-flex items-center gap-2 text-sm font-bold text-neutral-400 hover:text-accent transition-colors duration-150 press">
									<LogOut size={15} class="shrink-0" aria-hidden="true" />
									{t('nav.logout')}
								</button>
							{:else if isAuthReady()}
								<a href="/login" onclick={() => (mobileOpen = false)} class="min-h-11 inline-flex items-center gap-2 text-sm font-black text-white hover:text-accent transition-colors duration-150">
									<User size={15} class="shrink-0" aria-hidden="true" />
									{t('nav.login')}
								</a>
							{/if}
						</div>
					</div>
				{/if}
			</div>
		</div>
	</nav>
	<main id="main-content" class="flex-1" tabindex="-1">
		<svelte:boundary onerror={(error) => console.error('[error-boundary]', error)}>
			{@render children()}
			{#snippet failed()}
				<div class="min-h-[40vh] flex items-center justify-center px-4">
					<div class="w-full max-w-md text-center border-2 border-black bg-white p-6">
						<div class="font-black text-2xl tracking-tight mb-2">页面出错了</div>
						<p class="text-sm text-neutral-500 font-bold mb-4">渲染时发生异常，请刷新重试。如果持续出现，请通过页面底部的反馈入口联系我们。</p>
						<a href="/" class="inline-flex items-center gap-1.5 text-sm font-black border-2 border-black px-4 py-2 bg-black text-white hover:bg-accent hover:border-accent transition-colors duration-150">
							返回首页
						</a>
					</div>
				</div>
			{/snippet}
		</svelte:boundary>
	</main>
	<footer class="bg-black text-white py-8 md:py-12 px-4 md:px-8">
		<div class="max-w-7xl mx-auto">
			<div class="flex flex-col md:flex-row md:items-start md:justify-between gap-6">
				<div>
					<span class="font-black text-lg md:text-xl">Tournix</span>
					<p class="text-sm text-neutral-400 mt-2">&copy; {new Date().getFullYear()} — Tournix Tournament Platform</p>
				</div>
				<div class="flex flex-col gap-2 md:items-end">
					<a href="mailto:support@tournix.app" class="text-sm font-bold text-white/80 border-b border-white/40 hover:text-accent hover:border-accent transition-colors duration-150 w-fit">
						{t('footer.support')}
					</a>
					<div class="flex gap-4 items-center">
						<button type="button" onclick={toggleLang} class="text-sm font-bold text-white/80 border-b border-white/40 hover:text-accent hover:border-accent transition-colors duration-150" aria-label="Switch language">{t('lang.name')}</button>
						<a href="/faq" class="text-sm font-bold text-white/80 border-b border-white/40 hover:text-accent hover:border-accent transition-colors duration-150">{t('footer.help')}</a>
						<a href="/privacy" class="text-sm font-bold text-white/80 border-b border-white/40 hover:text-accent hover:border-accent transition-colors duration-150">{t('footer.privacy')}</a>
						<a href="/terms" class="text-sm font-bold text-white/80 border-b border-white/40 hover:text-accent hover:border-accent transition-colors duration-150">{t('footer.terms')}</a>
					</div>
				</div>
			</div>
		</div>
	</footer>
</div>

<Toast />
		<CookieConsent />
{/if}
