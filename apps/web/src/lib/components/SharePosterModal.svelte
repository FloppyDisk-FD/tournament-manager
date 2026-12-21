<script lang="ts">
	import QRCode from 'qrcode';
	import { X, Download, Copy, MessageSquareText, Trophy } from 'lucide-svelte';
	import { FORMAT_MAP, TOURNAMENT_STATUS_MAP } from '$lib/constants/tournament';
	import { success, error } from '$lib/stores/toast.svelte';

	interface Props {
		open: boolean;
		tournament: any;
		teamCount?: number;
		onclose: () => void;
	}

	let { open, tournament, teamCount, onclose }: Props = $props();

	let posterTheme = $state<'dark' | 'light'>('dark');
	let qrDataUrl = $state('');
	let shareUrl = $state('');
	let shareHost = $state('');
	let exporting = $state(false);
	let posterEl: HTMLElement | undefined = $state();

	const formatLabel = $derived(FORMAT_MAP[tournament?.format] ?? tournament?.format ?? '—');
	const statusInfo = $derived(
		TOURNAMENT_STATUS_MAP[tournament?.status ?? ''] ?? { label: tournament?.status ?? '赛事', variant: 'bg-neutral-100 text-black' }
	);
	const entryFee = $derived(Number(tournament?.entryFee ?? tournament?.entry_fee ?? 0));
	const maxTeams = $derived(tournament?.maxTeams ?? tournament?.max_teams ?? '—');
	const boCount = $derived(tournament?.boCount ?? tournament?.bo_count ?? 3);
	const teamScaleText = $derived(teamCount != null ? `${teamCount}/${maxTeams} 队` : `${maxTeams} 队`);

	$effect(() => {
		if (!open || !tournament?.id || typeof window === 'undefined') return;
		const url = `${window.location.origin}/tournaments/${tournament.id}`;
		shareUrl = url;
		shareHost = window.location.host;
		QRCode.toDataURL(url, {
			width: 240,
			margin: 1,
			color: { dark: '#0a0a0a', light: '#ffffff' },
		})
			.then((dataUrl) => {
				qrDataUrl = dataUrl;
			})
			.catch(() => {
				qrDataUrl = '';
			});
	});

	$effect(() => {
		if (!open || typeof window === 'undefined') return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') onclose();
		};
		window.addEventListener('keydown', onKey);
		return () => window.removeEventListener('keydown', onKey);
	});

	async function downloadPoster() {
		if (!posterEl || exporting) return;
		exporting = true;
		try {
			const { toPng } = await import('html-to-image');
			const dataUrl = await toPng(posterEl, {
				pixelRatio: 2,
				backgroundColor: posterTheme === 'dark' ? '#0a0a0a' : '#ffffff',
			});
			const link = document.createElement('a');
			link.download = `${tournament?.name ?? 'tournix'}-poster.png`;
			link.href = dataUrl;
			link.click();
			success('招募海报已导出');
		} catch (e: any) {
			error(e?.message || '海报导出失败，请重试');
		} finally {
			exporting = false;
		}
	}

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(shareUrl);
			success('报名链接已复制');
		} catch {
			error('复制失败，请手动复制地址');
		}
	}

	async function copyPromoText() {
		const lines = [
			`【${tournament?.name ?? '电竞赛事'}】火热招募中！`,
			`赛制：${formatLabel} · BO${boCount} · 规模 ${maxTeams} 队`,
			`报名费：${entryFee > 0 ? `¥${entryFee}` : '免费参赛'}`,
			`点击查看赛程 / 立即报名：${shareUrl}`,
		];
		try {
			await navigator.clipboard.writeText(lines.join('\n'));
			success('群招募文案已复制');
		} catch {
			error('复制失败，请重试');
		}
	}
</script>

{#if open}
	<div
		class="fixed inset-0 z-[120] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
		role="dialog"
		aria-modal="true"
		aria-label="分享与招募海报"
		tabindex="-1"
		onclick={(e) => { if (e.target === e.currentTarget) onclose(); }}
		onkeydown={(e) => { if (e.key === 'Escape') onclose(); }}
	>
		<div class="w-full max-w-[780px] rounded-2xl border border-zinc-200 bg-white shadow-2xl my-auto overflow-hidden">
			<!-- Modal Header -->
			<div class="flex items-center justify-between px-5 py-4 bg-zinc-950 text-white">
				<div class="flex items-center gap-2.5">
					<span class="w-1.5 h-4 rounded-full bg-red-600 shrink-0" aria-hidden="true"></span>
					<span class="font-semibold text-sm tracking-tight">分享与招募海报</span>
				</div>
				<button
					type="button"
					onclick={onclose}
					aria-label="关闭弹窗"
					class="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors duration-150"
				>
					<X size={18} aria-hidden="true" />
				</button>
			</div>

			<div class="p-5 md:p-6 grid grid-cols-1 md:grid-cols-[auto_1fr] gap-6 items-start">
				<!-- 海报预览画布 -->
				<div class="flex justify-center">
					<div
						bind:this={posterEl}
						class="w-[340px] max-w-full border-2 overflow-hidden relative {posterTheme === 'dark' ? 'bg-neutral-950 text-white border-black' : 'bg-white text-black border-black'}"
						style={posterTheme === 'dark'
							? 'background-image: linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px); background-size: 20px 20px;'
							: 'background-image: linear-gradient(to right, rgba(0,0,0,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(0,0,0,0.04) 1px, transparent 1px); background-size: 20px 20px;'}
					>
						<div class="h-1.5 w-full bg-accent"></div>
						<div class="p-5 space-y-5">
							<!-- Brand & Status -->
							<div class="flex items-center justify-between gap-2">
								<span class="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.2em]">
									<Trophy size={13} class="text-accent shrink-0" aria-hidden="true" />
									TOURNIX
								</span>
								<span class="text-[10px] font-black px-2 py-0.5 border {posterTheme === 'dark' ? 'border-white/40 bg-accent text-white' : 'border-black bg-black text-white'}">
									{statusInfo.label}
								</span>
							</div>

							<!-- Title -->
							<div>
								<div class="text-[11px] font-bold uppercase tracking-widest {posterTheme === 'dark' ? 'text-white/60' : 'text-neutral-500'} mb-1.5">
									{tournament?.game || '综合电竞赛事'}
								</div>
								<h2 class="font-black text-2xl leading-tight tracking-tight break-words">
									{tournament?.name ?? 'Tournix 赛事'}
								</h2>
							</div>

							<!-- 2x2 Info Grid -->
							<div class="grid grid-cols-2 border {posterTheme === 'dark' ? 'border-white/25 bg-black/50' : 'border-black bg-white/90'}">
								<div class="p-3 border-r border-b {posterTheme === 'dark' ? 'border-white/25' : 'border-black'}">
									<div class="text-[10px] font-bold uppercase tracking-widest {posterTheme === 'dark' ? 'text-white/50' : 'text-neutral-500'}">赛制</div>
									<div class="font-black text-sm mt-0.5">{formatLabel}</div>
								</div>
								<div class="p-3 border-b {posterTheme === 'dark' ? 'border-white/25' : 'border-black'}">
									<div class="text-[10px] font-bold uppercase tracking-widest {posterTheme === 'dark' ? 'text-white/50' : 'text-neutral-500'}">规模</div>
									<div class="font-black text-sm mt-0.5 tabular-nums">{teamScaleText}</div>
								</div>
								<div class="p-3 border-r {posterTheme === 'dark' ? 'border-white/25' : 'border-black'}">
									<div class="text-[10px] font-bold uppercase tracking-widest {posterTheme === 'dark' ? 'text-white/50' : 'text-neutral-500'}">局数</div>
									<div class="font-black text-sm mt-0.5 tabular-nums">BO{boCount}</div>
								</div>
								<div class="p-3">
									<div class="text-[10px] font-bold uppercase tracking-widest {posterTheme === 'dark' ? 'text-white/50' : 'text-neutral-500'}">报名费</div>
									<div class="font-black text-sm mt-0.5 tabular-nums {entryFee > 0 ? 'text-accent' : ''}">{entryFee > 0 ? `¥${entryFee}` : '免费'}</div>
								</div>
							</div>

							<!-- QR Footer -->
							<div class="flex items-center gap-3.5 pt-1 border-t {posterTheme === 'dark' ? 'border-white/20' : 'border-black/20'}">
								<div class="p-1.5 bg-white border border-black shrink-0 w-[88px] h-[88px] flex items-center justify-center">
									{#if qrDataUrl}
										<img src={qrDataUrl} alt="赛事二维码" class="w-full h-full object-contain" />
									{:else}
										<span class="text-[10px] font-bold text-neutral-400">生成中</span>
									{/if}
								</div>
								<div class="min-w-0">
									<div class="font-black text-sm leading-snug">扫码查看赛程</div>
									<div class="font-black text-sm leading-snug text-accent">立即报名参赛</div>
									{#if shareHost}
										<div class="text-[10px] font-bold mt-1.5 truncate {posterTheme === 'dark' ? 'text-white/45' : 'text-neutral-500'}">{shareHost}</div>
									{/if}
								</div>
							</div>
						</div>
					</div>
				</div>

				<!-- 控制区 -->
				<div class="space-y-5">
					<div>
						<div class="text-xs font-black uppercase tracking-widest text-neutral-500 mb-2">海报主题</div>
						<div class="grid grid-cols-2 border-2 border-black" role="tablist" aria-label="海报主题切换">
							<button
								type="button"
								role="tab"
								aria-selected={posterTheme === 'dark'}
								onclick={() => (posterTheme = 'dark')}
								class="py-2 text-xs font-black transition-colors duration-150 {posterTheme === 'dark' ? 'bg-black text-white' : 'bg-white text-black hover:bg-neutral-100'}"
							>暗黑赛博</button>
							<button
								type="button"
								role="tab"
								aria-selected={posterTheme === 'light'}
								onclick={() => (posterTheme = 'light')}
								class="py-2 text-xs font-black border-l-2 border-black transition-colors duration-150 {posterTheme === 'light' ? 'bg-black text-white' : 'bg-white text-black hover:bg-neutral-100'}"
							>极简白报</button>
						</div>
					</div>

					<div class="space-y-2.5">
						<button
							type="button"
							onclick={downloadPoster}
							disabled={exporting || !qrDataUrl}
							class="w-full py-3 px-4 bg-black text-white font-black text-sm border-2 border-black hover:bg-accent hover:border-accent disabled:opacity-50 transition-colors duration-150 inline-flex items-center justify-center gap-2"
						>
							<Download size={16} class="shrink-0" aria-hidden="true" />
							{exporting ? '正在导出...' : '下载 PNG 海报'}
						</button>
						<button
							type="button"
							onclick={copyPromoText}
							class="w-full py-2.5 px-4 bg-white text-black font-black text-sm border-2 border-black hover:bg-neutral-100 transition-colors duration-150 inline-flex items-center justify-center gap-2"
						>
							<MessageSquareText size={16} class="shrink-0" aria-hidden="true" />
							复制群招募文案
						</button>
						<button
							type="button"
							onclick={copyLink}
							class="w-full py-2.5 px-4 bg-white text-black font-bold text-sm border border-black hover:bg-neutral-100 transition-colors duration-150 inline-flex items-center justify-center gap-2"
						>
							<Copy size={15} class="shrink-0" aria-hidden="true" />
							复制报名链接
						</button>
					</div>

					{#if shareUrl}
						<div class="border border-black/25 bg-neutral-50 p-3">
							<div class="text-[10px] font-bold uppercase tracking-widest text-neutral-400 mb-1">直达链接</div>
							<div class="text-xs font-mono text-neutral-700 break-all">{shareUrl}</div>
						</div>
					{/if}
					<p class="text-xs text-neutral-500 leading-relaxed">
						导出为 2x 高清 PNG，适合直接发微信群、QQ 群、Discord 或朋友圈招募参赛队伍。
					</p>
				</div>
			</div>
		</div>
	</div>
{/if}
