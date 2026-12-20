import { redirect, isRedirect } from '@sveltejs/kit';
import { apiFetch } from '$lib/api/client';
import { initAuth } from '$lib/stores/auth.svelte';

function ensureAuthorized(res: Response, url: URL) {
	if (res.status === 401) {
		throw redirect(302, `/login?redirect=${encodeURIComponent(url.pathname + url.search)}`);
	}
}

export const load = async ({ url }) => {
	let stats = { tournaments: 0, ongoing: 0, completed: 0, teams: 0 };
	let recent: any[] = [];
	const currentUser = await initAuth();
	try {
		const res = await apiFetch('/api/v1/tournaments?limit=100&mine=1');
		ensureAuthorized(res, url);
		if (res.ok) {
			const data = await res.json();
			const items: any[] = data.items ?? [];
			stats.tournaments = data.total ?? items.length;
			stats.ongoing = items.filter((t: any) => t.status === 'ongoing').length;
			stats.completed = items.filter((t: any) => t.status === 'completed').length;
			// 最近 5 个赛事（API 默认按创建时间倒序）
			recent = items.slice(0, 5);
		}
	} catch (e) {
		if (isRedirect(e)) throw e;
		console.error('[admin overview] fetch tournaments failed:', e);
	}
	// 队伍库接口仅系统管理员可访问：tournament_manager 不发起请求，避免 403 噪音
	if (currentUser?.role === 'admin') {
		try {
			const teamsRes = await apiFetch('/api/v1/teams');
			if (teamsRes.ok) {
				const teamsData = await teamsRes.json();
				stats.teams = Array.isArray(teamsData) ? teamsData.length : 0;
			}
		} catch (e) {
			console.error('[admin overview] fetch teams failed:', e);
		}
	}
	return { stats, recent };
};