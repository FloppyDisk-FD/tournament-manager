<script lang="ts">
	import { browser } from '$app/environment';
	import { onMount } from 'svelte';

	const STORAGE_KEY = 'tournix-cookie-consent';
	let visible = $state(false);
	let dialogEl = $state<HTMLElement | null>(null);
	let accepted = $state(false);

	onMount(() => {
		if (!browser) return;
		const saved = localStorage.getItem(STORAGE_KEY);
		if (saved !== 'accepted' && saved !== 'rejected') {
			setTimeout(() => (visible = true), 800);
		}
		const onKeydown = (e: KeyboardEvent) => {
			if (e.key === 'Escape' && visible && !accepted) reject();
		};
		window.addEventListener('keydown', onKeydown);
		return () => window.removeEventListener('keydown', onKeydown);
	});

	$effect(() => {
		if (visible) {
			requestAnimationFrame(() => dialogEl?.querySelector<HTMLElement>('button')?.focus());
		}
	});

	function accept() {
		if (browser) localStorage.setItem(STORAGE_KEY, 'accepted');
		accepted = true;
		visible = false;
	}

	function reject() {
		if (browser) localStorage.setItem(STORAGE_KEY, 'rejected');
		accepted = true;
		visible = false;
	}
</script>

{#if visible}
	<div
		bind:this={dialogEl}
		class="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-2xl rounded-2xl border border-zinc-200 bg-white/95 backdrop-blur-md p-4 shadow-xl"
		role="dialog"
		aria-modal="true"
		aria-label="Cookie 设置"
	>
		<div class="flex flex-col sm:flex-row items-start sm:items-center gap-3.5">
			<div class="flex-1 min-w-0">
				<div class="font-semibold text-sm text-zinc-950">Cookie 设置</div>
				<p class="text-xs text-zinc-500 mt-0.5 leading-relaxed">
					我们使用必要 Cookie 保持登录状态与界面偏好。
					<a href="/privacy" class="font-medium text-red-600 hover:underline underline-offset-2">隐私政策</a>
				</p>
			</div>
			<div class="flex items-center gap-2 shrink-0">
				<button
					type="button"
					onclick={reject}
					class="min-h-9 rounded-lg border border-zinc-300 px-3.5 text-xs font-semibold bg-white text-zinc-700 hover:bg-zinc-50 transition-colors"
				>仅必要</button>
				<button
					type="button"
					onclick={accept}
					class="min-h-9 rounded-lg px-3.5 text-xs font-semibold bg-zinc-950 text-white hover:bg-zinc-800 transition-colors"
				>全部接受</button>
			</div>
		</div>
	</div>
{/if}
