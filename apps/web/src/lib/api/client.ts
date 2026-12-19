import { getAuthToken } from '$lib/neon-auth';

/**
 * API 客户端：所有请求带上 Neon JWT（Authorization: Bearer）。
 * - 无会话（未登录）时照常发请求（公开端点可用），不带 Authorization。
 * - 401 清空本地状态并跳转登录页；token 不落 localStorage，每次从 Neon 会话获取。
 */

const BASE = '/api/v1';

async function authHeader(): Promise<Record<string, string>> {
	const token = await getAuthToken();
	return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request<T>(method: string, path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
	const headers: Record<string, string> = {
		'Content-Type': 'application/json',
		...(await authHeader()),
	};

	// 写操作默认带幂等 key（组件可在操作开始时生成并复用，重试同 key 防重复创建）
	if (idempotencyKey || (method !== 'GET' && typeof crypto !== 'undefined' && crypto?.randomUUID)) {
		headers['Idempotency-Key'] = idempotencyKey ?? crypto.randomUUID();
	}

	const res = await fetch(`${BASE}${path}`, {
		method,
		headers,
		credentials: 'include',
		body: body ? JSON.stringify(body) : undefined,
	});

	if (!res.ok) {
		const text = await res.text().catch(() => '');
		let message = `请求失败 (${res.status})`;
		try {
			const json = JSON.parse(text);
			if (json?.error?.message) message = json.error.message;
			else if (typeof json?.error === 'string') message = json.error;
			else if (json?.message) message = json.message;
		} catch {}
		// 401 未授权：跳转登录页（整页跳转移除内存中的会话状态）
		if (res.status === 401) {
			if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
				const redirect = encodeURIComponent(window.location.pathname + window.location.search);
				window.location.href = `/login?redirect=${redirect}`;
			}
			throw new Error('登录已过期，请重新登录');
		}
		throw new Error(message);
	}

	return res.json();
}

/** 供 `+page.ts` load 使用：附加 Neon Bearer 后请求（仅浏览器端；admin 子树 ssr=false） */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
	const headers = new Headers(init.headers);
	const token = await getAuthToken();
	if (token) headers.set('Authorization', `Bearer ${token}`);
	return fetch(path, { ...init, headers });
}

export const api = {
	get: <T = unknown>(path: string) => request<T>('GET', path),
	post: <T = unknown>(path: string, body?: unknown, key?: string) => request<T>('POST', path, body, key),
	put: <T = unknown>(path: string, body?: unknown, key?: string) => request<T>('PUT', path, body, key),
	del: <T = unknown>(path: string, body?: unknown, key?: string) => request<T>('DELETE', path, body, key),
};