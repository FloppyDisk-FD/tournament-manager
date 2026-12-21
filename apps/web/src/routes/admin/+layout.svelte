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
	<nav class="flex-1 p-3" aria-label="管理后台导航">
		{#each navGroups as group}
			<div class="px-3 pt-2 pb-2">
				<span class="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-neutral-400">{group.label}</span>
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
						class="flex items-center gap-2.5 px-3 py-2 text-sm font-medium border-l-2 transition-colors duration-150 {active
							? 'bg-black text-white border-l-accent font-semibold'
							: 'text-neutral-700 border-l-transparent hover:bg-neutral-100 hover:text-black'}"
					>
						<Icon size={15} class="shrink-0 {active ? 'text-white' : 'text-neutral-400'}" aria-hidden="true" />
						<span>{item.label}</span>
					</a>
				{/each}
			</div>
		{/each}
	</nav>
	<div class="p-4 border-t border-neutral-200 bg-neutral-50">
		<div class="font-mono text-[10px] uppercase tracking-[0.12em] text-neutral-400 mb-1">当前用户</div>
		<div class="text-sm font-bold text-black truncate mb-2.5">{getUser()?.username ?? ''}</div>
		<button
			type="button"
			onclick={logout}
			class="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:text-black transition-colors"
		>
			<LogOut size={13} aria-hidden="true" />
			退出登录 →
		</button>
	</div>
{/snippet}

<div class="min-h-screen flex flex-col md:flex-row">
	<header class="md:hidden sticky top-14 z-40 bg-white border-b border-black flex items-center justify-between px-4 h-12">
		<div class="flex items-center gap-2.5 min-w-0">
			<button onclick={() => (sidebarOpen = true)} class="p-1.5 -ml-1.5 press" aria-label="打开菜单" aria-expanded={sidebarOpen} aria-controls="admin-sidebar-mobile">
				<Menu size={20} aria-hidden="true" />
			</button>
			<h2 class="font-bold text-sm tracking-tight text-black truncate">管理后台</h2>
		</div>
		<span class="font-mono text-[10px] uppercase tracking-[0.14em] text-neutral-500">Admin</span>
	</header>

	{#if sidebarOpen}
		<div class="fixed inset-0 z-40 bg-black/40 md:hidden" onclick={() => (sidebarOpen = false)} aria-hidden="true"></div>
	{/if}

	<aside
		id="admin-sidebar-mobile"
		class="md:hidden fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-black flex flex-col transition-transform duration-200 ease-out {sidebarOpen ? 'translate-x-0' : '-translate-x-full'}"
		aria-label="管理后台导航（移动端）"
	>
		<div class="p-4 border-b border-black flex items-center justify-between">
			<div>
				<h2 class="font-black text-base tracking-tight text-black">管理后台</h2>
				<p class="font-mono text-[10px] text-neutral-400 uppercase tracking-[0.14em] mt-0.5">Admin Console</p>
			</div>
			<button onclick={() => (sidebarOpen = false)} class="p-2 press" aria-label="关闭菜单">
				<X size={18} aria-hidden="true" />
			</button>
		</div>
		{@render navContent(() => (sidebarOpen = false))}
	</aside>

	<aside class="hidden md:flex w-56 border-r border-neutral-300 bg-white flex-col shrink-0">
		<div class="p-4 border-b border-black">
			<h2 class="font-black text-base tracking-tight text-black">管理后台</h2>
			<p class="font-mono text-[10px] text-neutral-400 uppercase tracking-[0.14em] mt-0.5">Admin Console</p>
		</div>
		{@render navContent(() => {})}
	</aside>

	<div class="flex-1 p-4 md:p-6 overflow-auto">
		{@render children()}
	</div>
</div>
