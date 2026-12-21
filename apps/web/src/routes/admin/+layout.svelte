<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { Menu, X, LayoutDashboard, Trophy, Users, ShieldCheck, LogOut } from 'lucide-svelte';
	import { getUser, logout, isAuthReady } from '$lib/stores/auth.svelte';

	let { children } = $props();

	let sidebarOpen = $state(false);
	const isAdmin = $derived(getUser()?.role === 'admin');

	let redirected = false;
	$effect(() => {
		if (redirected || !isAuthReady()) return;
		const user = getUser();
		if (!user) {
			redirected = true;
			goto(`/login?redirect=${encodeURIComponent(page.url.pathname + page.url.search)}`);
			return;
		}
		if (user.role !== 'admin' && user.role !== 'tournament_manager') {
			redirected = true;
			goto('/');
		}
	});

	const navGroups = $derived([
		{
			label: '控制台',
			items: [
				{ href: '/admin', label: '概览', icon: LayoutDashboard, exact: true },
				{ href: '/admin/tournaments', label: '赛事管理', icon: Trophy, exact: false },
				...(isAdmin
					? [
							{ href: '/admin/teams', label: '队伍库', icon: Users, exact: false },
							{ href: '/admin/users', label: '用户管理', icon: ShieldCheck, exact: false },
						]
					: []),
			],
		},
	]);

	function isActive(href: string, exact: boolean): boolean {
		const path = page.url.pathname;
		return exact ? path === href : path === href || path.startsWith(href + '/');
	}

	onMount(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') sidebarOpen = false;
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	});

	$effect(() => {
		document.body.style.overflow = sidebarOpen ? 'hidden' : '';
	});
</script>

{#snippet navContent(close: () => void)}
	<nav class="flex-1 p-3 space-y-5" aria-label="管理后台导航">
		{#each navGroups as group}
			<div>
				<div class="px-3 pb-2">
					<span class="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">{group.label}</span>
				</div>
				<div class="space-y-0.5">
					{#each group.items as item}
						{@const Icon = item.icon}
						{@const active = isActive(item.href, item.exact)}
						<a
							href={item.href}
							onclick={close}
							data-sveltekit-preload-data="hover"
							aria-current={active ? 'page' : undefined}
							class="flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-150 {active
								? 'bg-zinc-950 text-white shadow-xs'
								: 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950'}"
						>
							<Icon size={16} class="shrink-0 {active ? 'text-red-500' : 'text-zinc-400'}" aria-hidden="true" />
							<span>{item.label}</span>
						</a>
					{/each}
				</div>
			</div>
		{/each}
	</nav>
	<div class="p-4 border-t border-zinc-200 bg-zinc-50/60">
		<div class="text-[11px] font-medium text-zinc-400 mb-0.5">当前登录</div>
		<div class="text-sm font-semibold text-zinc-900 truncate mb-2.5">{getUser()?.username ?? ''}</div>
		<button
			type="button"
			onclick={logout}
			class="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:text-red-700 transition-colors"
		>
			<LogOut size={13} aria-hidden="true" />
			退出登录
		</button>
	</div>
{/snippet}

<div class="min-h-screen flex flex-col md:flex-row">
	<!-- 移动端顶栏 -->
	<header class="md:hidden sticky top-16 z-40 bg-white/95 backdrop-blur-md border-b border-zinc-200 flex items-center justify-between px-4 h-13">
		<div class="flex items-center gap-2.5 min-w-0">
			<button
				type="button"
				onclick={() => (sidebarOpen = true)}
				class="p-1.5 -ml-1.5 rounded-lg text-zinc-700 hover:bg-zinc-100 transition-colors"
				aria-label="打开菜单"
				aria-expanded={sidebarOpen}
				aria-controls="admin-sidebar-mobile"
			>
				<Menu size={20} aria-hidden="true" />
			</button>
			<h2 class="font-bold text-sm tracking-tight text-zinc-950 truncate">管理后台</h2>
		</div>
		<span class="rounded-full bg-zinc-100 text-zinc-600 px-2.5 py-0.5 text-[10px] font-semibold">Admin</span>
	</header>

	<!-- 移动端遮罩 -->
	{#if sidebarOpen}
		<div
			class="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs md:hidden"
			onclick={() => (sidebarOpen = false)}
			aria-hidden="true"
		></div>
	{/if}

	<!-- 移动端抽屉 -->
	<aside
		id="admin-sidebar-mobile"
		class="md:hidden fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-zinc-200 shadow-2xl flex flex-col transition-transform duration-200 ease-out {sidebarOpen ? 'translate-x-0' : '-translate-x-full'}"
		aria-label="管理后台导航（移动端）"
	>
		<div class="p-4 border-b border-zinc-200 flex items-center justify-between">
			<div>
				<h2 class="font-bold text-base tracking-tight text-zinc-950">管理后台</h2>
				<p class="text-[11px] text-zinc-400 font-medium mt-0.5">Admin Console</p>
			</div>
			<button type="button" onclick={() => (sidebarOpen = false)} class="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100" aria-label="关闭菜单">
				<X size={18} aria-hidden="true" />
			</button>
		</div>
		{@render navContent(() => (sidebarOpen = false))}
	</aside>

	<!-- 桌面端侧边栏 -->
	<aside class="hidden md:flex w-60 border-r border-zinc-200 bg-white flex-col shrink-0">
		<div class="px-5 py-4 border-b border-zinc-200">
			<h2 class="font-bold text-base tracking-tight text-zinc-950">管理后台</h2>
			<p class="text-[11px] text-zinc-400 font-medium mt-0.5">Admin Console</p>
		</div>
		{@render navContent(() => {})}
	</aside>

	<div class="flex-1 p-4 md:p-8 overflow-auto">
		{@render children()}
	</div>
</div>
