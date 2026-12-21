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
		class="fixed bottom-0 left-0 right-0 z-50 border-t border-black bg-white p-4 shadow-md"
		role="dialog"
		aria-modal="true"
		aria-label="Cookie 设置"
	>
		<div class="max-w-5xl mx-auto flex flex-col md:flex-row items-start md:items-center gap-3">
			<div class="flex-1 min-w-0">
				<div class="font-bold text-xs uppercase tracking-[0.1em] text-black">Cookie 设置</div>
				<p class="text-xs text-neutral-600 mt-0.5">
					我们使用必要 Cookie 保持登录状态与界面偏好。
					<a href="/privacy" class="font-semibold text-black underline underline-offset-2 hover:text-accent">隐私政策</a>
				</p>
			</div>
			<div class="flex items-center gap-2 shrink-0">
				<button
					type="button"
					onclick={reject}
					class="min-h-9 border border-neutral-300 px-4 text-xs font-semibold bg-white text-black hover:border-black transition-colors"
				>仅必要</button>
				<button
					type="button"
					onclick={accept}
					class="min-h-9 border border-black px-4 text-xs font-semibold bg-black text-white hover:bg-accent hover:border-accent transition-colors"
				>全部接受</button>
			</div>
		</div>
	</div>
{/if}
