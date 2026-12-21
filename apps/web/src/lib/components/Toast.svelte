<script lang="ts">
	import { getToasts, dismiss } from '$lib/stores/toast.svelte';
	import { cn } from '$lib/utils';
	import { Check, AlertCircle, Info, X } from 'lucide-svelte';

	const variantMap = {
		success: { box: 'bg-zinc-950 text-white border border-zinc-800', icon: 'bg-emerald-500/20 text-emerald-400', bar: 'bg-emerald-400' },
		error: { box: 'bg-white text-zinc-950 border border-red-200', icon: 'bg-red-50 text-red-600', bar: 'bg-red-500' },
		info: { box: 'bg-white text-zinc-950 border border-zinc-200', icon: 'bg-zinc-100 text-zinc-700', bar: 'bg-zinc-900' },
	};

	let toasts = $derived(getToasts());
</script>

{#if toasts.length > 0}
	<div
		class="fixed top-20 right-4 z-[100] flex flex-col gap-2.5 pointer-events-none w-80 max-w-[calc(100vw-2rem)]"
		aria-live="polite"
	>
		{#each toasts as t (t.id)}
			{@const v = variantMap[t.type]}
			<div
				class={cn(
					'pointer-events-auto relative overflow-hidden rounded-xl shadow-lg font-sans',
					t.leaving ? 'opacity-0 transition-opacity duration-150' : 'animate-enter',
					v.box
				)}
				role={t.type === 'error' ? 'alert' : 'status'}
			>
				<div class="px-3.5 py-3 flex items-center gap-3">
					<span
						class="shrink-0 w-6 h-6 rounded-full flex items-center justify-center {v.icon}"
						aria-hidden="true"
					>
						{#if t.type === 'success'}
							<Check size={14} strokeWidth={2.5} />
						{:else if t.type === 'error'}
							<AlertCircle size={14} strokeWidth={2.25} />
						{:else}
							<Info size={14} strokeWidth={2.25} />
						{/if}
					</span>
					<span class="flex-1 text-sm font-medium leading-snug">{t.message}</span>
					<button
						onclick={() => dismiss(t.id)}
						class="shrink-0 opacity-60 hover:opacity-100 transition-opacity duration-150 p-1 rounded-md"
						aria-label="关闭通知"
					>
						<X size={14} />
					</button>
				</div>
				<div class="absolute bottom-0 left-0 right-0 h-0.5 {t.leaving ? 'opacity-0' : ''}">
					<div
						class="toast-progress h-full {v.bar} opacity-70"
						style="animation-duration:{t.duration}ms;"
					></div>
				</div>
			</div>
		{/each}
	</div>
{/if}
