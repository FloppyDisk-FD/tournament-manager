import { browser } from '$app/environment';
import { getAuthToken, getNeonAuth } from '$lib/neon-auth';

/**
 * 认证状态（Neon Managed Better Auth）：
 * - 启动时 initAuth() 读取 Neon 会话，再经 /auth/me 取得本地映射用户（角色以本地 users 表为准）
 * - getUser() 在组件中响应式可用（模块级 $state）
 * - 登出调用 Neon signOut 后整页回到首页
 */
export interface AuthUser {
	id: string;
	username: string;
	role: string;
}

let current = $state<AuthUser | null>(null);
let ready = $state(false);
let pending: Promise<AuthUser | null> | null = null;

export function getUser(): AuthUser | null {
	return current;
}

/** 认证状态是否已解析完成（admin 守卫等需要区分「未加载」与「未登录」） */
export function isAuthReady(): boolean {
	return ready;
}

export function isLoggedIn(): boolean {
	return !!current;
}

export function isAdmin(): boolean {
	return current?.role === 'admin';
}

export function isTournamentManager(): boolean {
	const r = current?.role;
	return r === 'admin' || r === 'tournament_manager';
}

/**
 * 从 Neon 会话读取当前用户并映射到本地 users（/auth/me）。
 * 未登录、会话失效或接口失败一律返回 null，不抛错、不打印细节。
 */
export async function refreshUser(): Promise<AuthUser | null> {
	if (!browser) return null;
	try {
		const token = await getAuthToken();
		if (!token) {
			current = null;
			return null;
		}
		const res = await fetch('/api/v1/auth/me', {
			headers: { Authorization: `Bearer ${token}` },
		});
		if (!res.ok) {
			current = null;
			return null;
		}
		const me = await res.json() as { id: string; username: string; role: string };
		current = { id: me.id, username: me.username, role: me.role };
		return current;
	} catch {
		current = null;
		return null;
	}
}

/** 应用启动时解析登录态（幂等；并发调用共享同一 Promise） */
export async function initAuth(): Promise<AuthUser | null> {
	if (!browser) return null;
	if (ready) return current;
	if (pending) return pending;
	pending = (async () => {
		try {
			return await refreshUser();
		} finally {
			ready = true;
			pending = null;
		}
	})();
	return pending;
}

/** 登出：结束 Neon 浏览器会话，清空本地状态并回到首页 */
export async function logout(): Promise<void> {
	if (!browser) return;
	try {
		await getNeonAuth().signOut();
	} catch {
		// 会话可能已失效：本地状态照样清空
	}
	current = null;
	ready = true;
	window.location.href = '/';
}