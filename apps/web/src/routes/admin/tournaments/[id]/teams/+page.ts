import { error, redirect } from '@sveltejs/kit';
import { apiFetch } from '$lib/api/client';

export const load = async ({ params, url }) => {
	const res1 = await apiFetch(`/api/v1/tournaments/${params.id}`);
	if (res1.status === 401) {
		throw redirect(302, `/login?redirect=${encodeURIComponent(url.pathname + url.search)}`);
	}
	if (!res1.ok) {
		throw error(res1.status === 404 ? 404 : 500, res1.status === 404 ? '赛事不存在' : '加载赛事失败');
	}
	const tournament = await res1.json();

	const res2 = await apiFetch(`/api/v1/tournaments/${params.id}/teams`);
	const rawTeams = res2.ok ? await res2.json() : [];
	const teams = Array.isArray(rawTeams) ? rawTeams : (rawTeams.items ?? []);

	return { tournament, teams };
};