<script lang="ts">
	import { page } from '$app/state';
	import { ArrowLeft, Home } from 'lucide-svelte';

	const status = $derived(page.status);
	const message = $derived(status === 404 ? '页面不存在' : status === 500 ? '服务器开小差了' : '出错了');
</script>

<svelte:head>
	<title>{status} — Tournix</title>
</svelte:head>

<div class="min-h-[65vh] flex items-center justify-center px-4 py-12">
	<div class="w-full max-w-md text-center">
		<div class="arena-surface rounded-2xl text-white px-6 py-10 mb-6 border border-white/10 shadow-xl">
			<div class="inline-flex items-center gap-2 rounded-full bg-white/10 border border-white/10 px-3 py-1 mb-4">
				<span class="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" aria-hidden="true"></span>
				<span class="text-[11px] font-semibold uppercase tracking-wider text-zinc-300">Error</span>
			</div>
			<div class="font-bold text-6xl tracking-tight tabular-nums text-white">{status}</div>
			<p class="text-sm font-medium text-zinc-400 mt-2">{message}</p>
		</div>

		<div class="flex items-center justify-center gap-3">
			<a
				href="/"
				class="inline-flex items-center gap-1.5 rounded-lg text-sm font-semibold px-4 py-2.5 bg-zinc-950 text-white hover:bg-zinc-800 shadow-xs transition-colors"
			>
				<Home size={14} class="shrink-0" aria-hidden="true" />
				返回首页
			</a>
			<a
				href="/tournaments"
				class="inline-flex items-center gap-1.5 rounded-lg text-sm font-semibold border border-zinc-300 px-4 py-2.5 bg-white text-zinc-900 hover:bg-zinc-50 shadow-xs transition-colors"
			>
				<ArrowLeft size={14} class="shrink-0" aria-hidden="true" />
				浏览赛事
			</a>
		</div>
	</div>
</div>
