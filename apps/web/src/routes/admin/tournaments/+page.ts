import { redirect } from '@sveltejs/kit';
import { apiFetch } from '$lib/api/client';

export const load = async ({ url }) => {
	let tournaments: any[] = [];
	let total = 0;
	const res = await apiFetch('/api/v1/tournaments?mine=1');
	if (res.status === 401) {
		throw redirect(302, `/login?redirect=${encodeURIComponent(url.pathname + url.search)}`);
	}
	if (res.ok) {
		const data = await res.json();
		tournaments = data.items ?? [];
		total = data.total ?? 0;
	}
	return { tournaments, total };
};