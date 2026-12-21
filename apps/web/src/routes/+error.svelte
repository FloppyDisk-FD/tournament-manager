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
		<div class="bg-white border-t-4 border-t-black border-x border-b border-neutral-300 px-6 py-10 mb-6">
			<div class="inline-flex items-center gap-2 mb-3">
				<span class="w-1.5 h-1.5 bg-accent shrink-0" aria-hidden="true"></span>
				<span class="font-mono text-[11px] uppercase tracking-[0.16em] text-neutral-500">Error</span>
			</div>
			<div class="font-black font-mono text-7xl tracking-[-0.04em] tabular-nums text-black">{status}</div>
			<p class="text-sm font-medium text-neutral-500 mt-2">{message}</p>
		</div>

		<div class="flex items-center justify-center gap-3">
			<a
				href="/"
				class="inline-flex items-center gap-1.5 text-xs font-semibold border border-black px-4 py-2.5 bg-black text-white hover:bg-accent hover:border-accent transition-colors"
			>
				<Home size={14} class="shrink-0" aria-hidden="true" />
				返回首页
			</a>
			<a
				href="/tournaments"
				class="inline-flex items-center gap-1.5 text-xs font-semibold border border-neutral-300 px-4 py-2.5 bg-white text-black hover:border-black transition-colors"
			>
				<ArrowLeft size={14} class="shrink-0" aria-hidden="true" />
				浏览赛事
			</a>
		</div>
	</div>
</div>
