export const load = async ({ url, fetch }) => {
	let tournaments: any[] = [];
	// 透传 URL 查询参数（q / game / format / fee / page）。
	// 浏览器前进/后退、深链或 goto 改变 URL 时 SvelteKit 都会重跑本 load，
	// 据此重新拉取正确的筛选数据；不依赖只在初始化执行一次的 $state。
	const params = new URLSearchParams({ status: 'completed', limit: '100' });
	for (const key of ['q', 'game', 'format', 'fee', 'page'] as const) {
		const v = url.searchParams.get(key);
		if (v) params.set(key, v);
	}
	try {
		const res = await fetch(`/api/v1/tournaments?${params}`, { credentials: 'include' });
		if (res.ok) {
			const data = await res.json();
			tournaments = data.items ?? [];
		}
	} catch (err) {
		console.error('[archived] fetch failed:', err);
	}
	return { tournaments };
};