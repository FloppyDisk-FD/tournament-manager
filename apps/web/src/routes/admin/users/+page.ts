import { redirect } from '@sveltejs/kit';
import { apiFetch } from '$lib/api/client';

// 用户管理（仅系统管理员；权限由 API 的 requireAdmin 兜底）
export const load = async ({ url }) => {
	const q = url.searchParams.get('q') ?? '';
	const page = url.searchParams.get('page') ?? '1';
	let users: any[] = [];
	let total = 0;
	try {
		const qs = new URLSearchParams();
		if (q) qs.set('q', q);
		qs.set('page', page);
		qs.set('limit', '20');
		const res = await apiFetch(`/api/v1/admin/users?${qs.toString()}`);
		if (res.status === 401) {
			throw redirect(302, `/login?redirect=${encodeURIComponent(url.pathname + url.search)}`);
		}
		if (res.ok) {
			const data = await res.json();
			users = data.items ?? [];
			total = data.total ?? 0;
		}
	} catch (e) {
		if (e && typeof e === 'object' && 'status' in e) throw e;
		console.error('[admin users] fetch failed:', e);
	}
	return { users, total, q, page: Number(page) };
};