<script lang="ts">
	import QRCode from 'qrcode';
	import { X, Download, Copy, MessageSquareText, Trophy, ImagePlus, Image as ImageIcon, Layers, Droplets, Contrast } from 'lucide-svelte';
	import { FORMAT_MAP, TOURNAMENT_STATUS_MAP } from '$lib/constants/tournament';
	import { success, error } from '$lib/stores/toast.svelte';

	type PosterPreset = 'frame' | 'anchor' | 'diagonal' | 'staggered' | 'zine' | 'classic';
	type PosterPalette = 'ink' | 'cobalt' | 'forest' | 'dark';

	interface Props {
		open: boolean;
		tournament: any;
		teamCount?: number;
		onclose: () => void;
	}

	let { open, tournament, teamCount, onclose }: Props = $props();

	let posterPreset = $state<PosterPreset>('frame');
	let posterPalette = $state<PosterPalette>('ink');
	let bgImageUrl = $state('');
	let bgImageName = $state('');
	let bgOverlay = $state(65);
	let bgBlur = $state(0);
	let bgInvertText = $state(false);
	let bgInputEl: HTMLInputElement | undefined = $state();
	let qrDataUrl = $state('');
	let shareUrl = $state('');
	let shareHost = $state('');
	let exporting = $state(false);
	let posterEl: HTMLElement | undefined = $state();

	const PRESETS: { id: PosterPreset; label: string }[] = [
		{ id: 'frame', label: '选框纵排' },
		{ id: 'anchor', label: '底锚三栏' },
		{ id: 'diagonal', label: '对角落版' },
		{ id: 'staggered', label: '错位居中' },
		{ id: 'zine', label: '画报分栏' },
		{ id: 'classic', label: '经典网格' },
	];

	const PALETTES: Record<
		PosterPalette,
		{
			label: string;
			bg: string;
			swatchBg: string;
			swatchFg: string;
			primary: string;
			accent: string;
			muted: string;
			faint: string;
			hairline: string;
			qrDark: string;
			qrLight: string;
			gridLine: string;
		}
	> = {
		ink: {
			label: '黑白红',
			bg: '#ffffff',
			swatchBg: '#0a0a0a',
			swatchFg: '#dc2626',
			primary: '#0a0a0a',
			accent: '#dc2626',
			muted: '#6b7280',
			faint: '#9ca3af',
			hairline: '#0a0a0a',
			qrDark: '#0a0a0a',
			qrLight: '#ffffff',
			gridLine: 'rgba(0,0,0,0.04)',
		},
		cobalt: {
			label: '钴蓝白',
			bg: '#ffffff',
			swatchBg: '#1d568f',
			swatchFg: '#d9483b',
			primary: '#1d568f',
			accent: '#d9483b',
			muted: '#7a8a99',
			faint: '#a8b3bd',
			hairline: '#1d568f',
			qrDark: '#1d568f',
			qrLight: '#ffffff',
			gridLine: 'rgba(29,86,143,0.05)',
		},
		forest: {
			label: '森绿米纸',
			bg: '#f4f2ea',
			swatchBg: '#135e3d',
			swatchFg: '#c85a32',
			primary: '#135e3d',
			accent: '#c85a32',
			muted: '#4d6b5b',
			faint: '#7b9486',
			hairline: '#135e3d',
			qrDark: '#135e3d',
			qrLight: '#f4f2ea',
			gridLine: 'rgba(19,94,61,0.06)',
		},
		dark: {
			label: '暗黑',
			bg: '#0a0a0a',
			swatchBg: '#0a0a0a',
			swatchFg: '#ffffff',
			primary: '#ffffff',
			accent: '#dc2626',
			muted: '#a3a3a3',
			faint: '#666666',
			hairline: 'rgba(255,255,255,0.65)',
			qrDark: '#0a0a0a',
			qrLight: '#ffffff',
			gridLine: 'rgba(255,255,255,0.06)',
		},
	};

	const palette = $derived(PALETTES[posterPalette]);
	const isInvertedBg = $derived(Boolean(bgImageUrl) && bgInvertText);
	const activePalette = $derived(
		isInvertedBg
			? {
					...palette,
					washBg: '#0a0a0a',
					primary: '#ffffff',
					muted: 'rgba(255,255,255,0.82)',
					faint: 'rgba(255,255,255,0.68)',
					hairline: 'rgba(255,255,255,0.75)',
					qrDark: '#0a0a0a',
					qrLight: '#ffffff',
				}
			: { ...palette, washBg: palette.bg }
	);
	const formatLabel = $derived(FORMAT_MAP[tournament?.format] ?? tournament?.format ?? '—');
	const statusInfo = $derived(
		TOURNAMENT_STATUS_MAP[tournament?.status ?? ''] ?? { label: tournament?.status ?? '赛事', variant: 'bg-neutral-100 text-black' }
	);
	const entryFee = $derived(Number(tournament?.entryFee ?? tournament?.entry_fee ?? 0));
	const maxTeams = $derived(tournament?.maxTeams ?? tournament?.max_teams ?? '—');
	const boCount = $derived(tournament?.boCount ?? tournament?.bo_count ?? 3);
	const teamScaleText = $derived(teamCount != null ? `${teamCount}/${maxTeams} 队` : `${maxTeams} 队`);
	const rawName = $derived(String(tournament?.name ?? 'Tournix 赛事').trim() || 'Tournix 赛事');

	const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

	function parseDate(raw: unknown): Date | null {
		if (!raw) return null;
		const d = new Date(String(raw));
		return Number.isNaN(d.getTime()) ? null : d;
	}

	const dateMeta = $derived.by(() => {
		const start =
			parseDate(tournament?.startDate ?? tournament?.start_date) ??
			parseDate(tournament?.createdAt ?? tournament?.created_at) ??
			new Date();
		const end = parseDate(tournament?.endDate ?? tournament?.end_date);
		const pad = (n: number) => String(n).padStart(2, '0');
		return {
			year: String(start.getFullYear()),
			startCn: `${start.getMonth() + 1}月${start.getDate()}日`,
			startDot: `${start.getMonth() + 1}.${pad(start.getDate())}`,
			startDow: `(${DOW[start.getDay()]})`,
			hasEnd: Boolean(end && end.getTime() >= start.getTime()),
			endCn: end ? `${end.getMonth() + 1}月${end.getDate()}日` : '',
			endDot: end ? `${end.getMonth() + 1}.${pad(end.getDate())}` : '',
			endDow: end ? `(${DOW[end.getDay()]})` : '',
		};
	});

	const formatEnMap: Record<string, string> = {
		single_elim: 'SINGLE ELIM',
		double_elim: 'DOUBLE ELIM',
		round_robin: 'ROUND ROBIN',
		swiss: 'SWISS STAGE',
	};

	const kickerLeft = 'TOURNIX';
	const kickerRight = $derived(
		formatEnMap[tournament?.format] ?? String(tournament?.game || 'OPEN CUP').toUpperCase().slice(0, 14)
	);
	const gameLabel = $derived(String(tournament?.game || '综合电竞赛事').trim());
	const feeShort = $derived(entryFee > 0 ? `¥${entryFee}` : '免费');
	const tournamentCover = $derived(String(tournament?.coverImage ?? tournament?.cover_image ?? '').trim());
	const isLatinTitle = $derived(/^[A-Za-z0-9\s\-_#]+$/.test(rawName));

	const microCopy = $derived.by(() => {
		const desc = String(tournament?.description ?? '')
			.replace(/[#*_`>[\]()]/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();
		if (desc) return desc.slice(0, 96);
		return `${gameLabel} · ${formatLabel} · 赛制规模 ${teamScaleText} · BO${boCount} · ${feeShort} · ${statusInfo.label}。扫描二维码查看实时赛程、对阵与报名入口。`;
	});

	const titleParts = $derived.by(() => {
		const text = rawName;
		const len = text.length;
		const compact = text.replace(/\s+/g, '');
		const cLen = compact.length;
		// 2-line split for anchor / diagonal (avoid unbalanced splits like "16" / "队单败淘汰")
		let line1 = text;
		let line2 = '';
		const spaceIdx = text.indexOf(' ');
		if (spaceIdx > 0 && spaceIdx < len - 1 && len <= 18) {
			const a = text.slice(0, spaceIdx).trim();
			const b = text.slice(spaceIdx + 1).trim();
			if (Math.abs(a.length - b.length) <= 2) {
				line1 = a;
				line2 = b;
			} else {
				const mid = Math.ceil(cLen / 2);
				line1 = compact.slice(0, mid);
				line2 = compact.slice(mid);
			}
		} else if (cLen > 4) {
			const mid = Math.ceil(cLen / 2);
			line1 = compact.slice(0, mid);
			line2 = compact.slice(mid);
		}
		// 3-cluster split for staggered (Ref 4)
		let top = compact;
		let lead = '';
		let tail = '';
		if (cLen >= 5) {
			const topEnd = Math.max(2, Math.floor(cLen * 0.4));
			top = compact.slice(0, topEnd);
			lead = compact.slice(topEnd, topEnd + 1);
			tail = compact.slice(topEnd + 1);
		} else if (cLen === 4) {
			top = compact.slice(0, 2);
			lead = compact.slice(2, 3);
			tail = compact.slice(3, 4);
		} else if (cLen === 3) {
			top = compact.slice(0, 1);
			lead = compact.slice(1, 2);
			tail = compact.slice(2, 3);
		} else if (cLen === 2) {
			top = compact.slice(0, 1);
			lead = compact.slice(1, 2);
		}

		// Adaptive font sizes so long names never clip or awkwardly orphan
		const maxLineLen = Math.max(line1.length, line2.length);
		const frameSize = cLen <= 3 ? 'text-[52px]' : cLen <= 6 ? 'text-[34px]' : cLen <= 10 ? 'text-[26px]' : 'text-[20px]';
		const anchorSize = maxLineLen <= 3 ? 'text-[36px]' : maxLineLen <= 4 ? 'text-[28px]' : maxLineLen <= 6 ? 'text-[22px]' : 'text-[18px]';
		const diagSize = maxLineLen <= 3 ? 'text-[42px]' : maxLineLen <= 4 ? 'text-[34px]' : maxLineLen <= 6 ? 'text-[27px]' : 'text-[22px]';
		const stagSize = cLen <= 4 ? 'text-[46px]' : cLen <= 7 ? 'text-[38px]' : cLen <= 10 ? 'text-[30px]' : 'text-[24px]';
		const zineSize = maxLineLen <= 3 ? 'text-[40px]' : maxLineLen <= 4 ? 'text-[32px]' : maxLineLen <= 6 ? 'text-[23px]' : 'text-[18px]';
		const zineSingleSize = cLen <= 2 ? 'text-[52px]' : 'text-[40px]';

		return { line1, line2, top, lead, tail, frameSize, anchorSize, diagSize, stagSize, zineSize, zineSingleSize, cLen };
	});

	$effect(() => {
		if (!open || !tournament?.id || typeof window === 'undefined') return;
		const url = `${window.location.origin}/tournaments/${tournament.id}`;
		shareUrl = url;
		shareHost = window.location.host;
		const darkColor = activePalette.qrDark;
		const lightColor = activePalette.qrLight;
		QRCode.toDataURL(url, {
			width: 240,
			margin: 1,
			color: { dark: darkColor, light: lightColor },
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

	$effect(() => {
		tournament?.id;
		bgImageUrl = '';
		bgImageName = '';
		bgOverlay = 65;
		bgBlur = 0;
		bgInvertText = false;
	});

	function handleBgFile(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		if (!file.type.startsWith('image/')) {
			error('请选择图片文件');
			input.value = '';
			return;
		}
		if (file.size > 10 * 1024 * 1024) {
			error('图片大小不能超过 10MB');
			input.value = '';
			return;
		}
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result === 'string') {
				bgImageUrl = reader.result;
				bgImageName = file.name;
			}
		};
		reader.onerror = () => error('读取图片失败，请重试');
		reader.readAsDataURL(file);
		input.value = '';
	}

	function useTournamentCover() {
		if (!tournamentCover) return;
		bgImageUrl = tournamentCover;
		bgImageName = '赛事封面';
	}

	function clearBgImage() {
		bgImageUrl = '';
		bgImageName = '';
		bgOverlay = 65;
		bgBlur = 0;
		bgInvertText = false;
	}

	async function downloadPoster() {
		if (!posterEl || exporting) return;
		exporting = true;
		try {
			const { toPng } = await import('html-to-image');
			const dataUrl = await toPng(posterEl, {
				pixelRatio: 2,
				backgroundColor: palette.bg,
			});
			const link = document.createElement('a');
			link.download = `${tournament?.name ?? 'tournix'}-${posterPreset}.png`;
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

{#snippet crossRow(count: number, size: number)}
	<div class="flex items-center gap-1" aria-hidden="true">
		{#each Array(count) as _}
			<svg width={size} height={size} viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.35">
				<path d="M2 2L10 10M10 2L2 10" />
			</svg>
		{/each}
	</div>
{/snippet}

{#snippet posterBg()}
	{#if bgImageUrl}
		<div class="absolute inset-0 overflow-hidden pointer-events-none z-0" aria-hidden="true">
			<img
				src={bgImageUrl}
				alt=""
				crossorigin={bgImageUrl.startsWith('data:') ? undefined : 'anonymous'}
				onerror={() => {
					error('背景图加载失败');
					clearBgImage();
				}}
				class="w-full h-full object-cover"
				style={bgBlur > 0 ? `filter: blur(${bgBlur}px); transform: scale(1.06);` : undefined}
			/>
			<div
				class="absolute inset-0"
				style="background-color: {activePalette.washBg}; opacity: {bgOverlay / 100};"
			></div>
		</div>
	{/if}
{/snippet}

{#snippet qrChip(sizeClass: string)}
	<div
		class="bg-white p-1 shrink-0 flex items-center justify-center border"
		style="border-color: {activePalette.hairline};"
	>
		{#if qrDataUrl}
			<img src={qrDataUrl} alt="赛事二维码" class="{sizeClass} object-contain block" />
		{:else}
			<span class="{sizeClass} flex items-center justify-center text-[10px] font-mono text-neutral-400">QR</span>
		{/if}
	</div>
{/snippet}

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
		<div class="w-full max-w-[820px] border border-black bg-white shadow-2xl my-auto overflow-hidden">
			<!-- Modal Header -->
			<div class="flex items-center justify-between px-5 py-3.5 bg-neutral-50 border-b border-black">
				<div class="flex items-center gap-2.5">
					<span class="w-[3px] h-4 bg-accent shrink-0" aria-hidden="true"></span>
					<span class="font-bold text-sm tracking-tight text-black">分享与招募海报</span>
				</div>
				<button
					type="button"
					onclick={onclose}
					aria-label="关闭弹窗"
					title="关闭"
					class="p-1 text-neutral-500 hover:text-black transition-colors duration-150"
				>
					<X size={18} aria-hidden="true" />
				</button>
			</div>

			<div class="p-5 md:p-6 grid grid-cols-1 md:grid-cols-[auto_1fr] gap-6 items-start">
				<!-- 海报预览画布 -->
				<div class="flex justify-center">
					{#if posterPreset === 'frame'}
						<!-- 预设 1：选框纵排 (Ref 1) -->
						<div
							bind:this={posterEl}
							class="w-[360px] h-[480px] max-w-full border border-neutral-300 relative overflow-hidden select-none"
							style="background-color: {palette.bg}; color: {activePalette.primary};"
						>
							{@render posterBg()}
							<div class="relative z-10 w-full h-full p-6 flex flex-col">
							<!-- 顶部行：左 micro-copy / 右竖排日期 -->
							<div class="flex items-start justify-between gap-4">
								<p
									class="text-[8.5px] leading-[1.55] max-w-[152px] line-clamp-6"
									style="color: {activePalette.faint};"
								>
									{microCopy}
								</p>
								<div class="flex items-start gap-1.5 shrink-0 pt-0.5">
									<div class="flex flex-col items-center">
										<span class="text-[8px] font-mono font-semibold tracking-wider leading-none" style="color: {activePalette.accent}; writing-mode: vertical-rl;">
											{dateMeta.year}
										</span>
										<span
											class="text-[18px] font-bold tracking-[0.12em] leading-none mt-2"
											style="color: {activePalette.primary}; writing-mode: vertical-rl;"
										>
											{dateMeta.startCn}
										</span>
									</div>
									{#if dateMeta.hasEnd}
										<div
											class="text-[18px] font-bold tracking-[0.12em] leading-none pt-7"
											style="color: {activePalette.primary}; writing-mode: vertical-rl;"
										>
											{dateMeta.endCn}
										</div>
									{:else}
										<div
											class="text-[14px] font-mono font-semibold tracking-[0.16em] leading-none pt-8"
											style="color: {activePalette.muted}; writing-mode: vertical-rl;"
										>
											BO{boCount}
										</div>
									{/if}
								</div>
							</div>

							<!-- 中央偏左：选框标题 -->
							<div class="mt-9 w-[262px] max-w-[86%]">
								<div
									class="flex items-baseline justify-between font-mono text-[13px] tracking-[0.12em] uppercase leading-none mb-1"
									style="color: {activePalette.faint};"
								>
									<span>{kickerLeft}</span>
									<span class="truncate max-w-[135px]">{kickerRight}</span>
								</div>
								<div class="relative border px-3.5 py-5" style="border-color: {activePalette.hairline};">
									<span class="absolute -top-[3px] -left-[3px] w-[5px] h-[5px] border" style="background-color: {activePalette.accent}; border-color: {activePalette.accent};"></span>
									<span class="absolute -top-[3px] -right-[3px] w-[5px] h-[5px] border" style="background-color: {activePalette.accent}; border-color: {activePalette.accent};"></span>
									<span class="absolute -bottom-[3px] -left-[3px] w-[5px] h-[5px] border" style="background-color: {activePalette.accent}; border-color: {activePalette.accent};"></span>
									<span class="absolute -bottom-[3px] -right-[3px] w-[5px] h-[5px] border" style="background-color: {activePalette.accent}; border-color: {activePalette.accent};"></span>
									<h2 class="font-black leading-[1.08] tracking-[-0.02em] break-words {titleParts.frameSize}">
										{rawName}
									</h2>
								</div>
							</div>

							<!-- 中右：错落副标题 -->
							<div class="mt-7 ml-auto text-right pr-2 space-y-1">
								<div class="text-[20px] font-medium tracking-[0.12em] leading-none" style="color: {activePalette.faint};">
									{formatLabel}
								</div>
								<div class="text-[16px] font-mono tracking-[0.06em] leading-none pl-10" style="color: {activePalette.faint};">
									{teamScaleText} · BO{boCount}
								</div>
							</div>

							<!-- 底部：左 X 阵列 / 右二维码与注记 -->
							<div class="mt-auto flex items-end justify-between gap-3 pt-4">
								<div class="space-y-1.5">
									<div style="color: {activePalette.primary};">{@render crossRow(7, 11)}</div>
									<div style="color: {activePalette.accent};">{@render crossRow(4, 11)}</div>
								</div>
								<div class="flex items-end gap-2.5">
									<div class="text-right max-w-[110px]">
										<div class="font-mono text-[8.5px] leading-tight truncate" style="color: {activePalette.muted};">
											{shareHost || 'tournix'}
										</div>
										<div class="font-mono text-[8.5px] leading-tight mt-0.5 inline-flex items-center justify-end gap-1" style="color: {activePalette.faint};">
											<span class="inline-block w-[5px] h-[5px] shrink-0" style="background-color: {activePalette.accent};" aria-hidden="true"></span>
											{feeShort} · {statusInfo.label}
										</div>
									</div>
									{@render qrChip('w-12 h-12')}
								</div>
							</div>
							</div>
						</div>
					{:else if posterPreset === 'anchor'}
						<!-- 预设 2：底锚三栏 (Ref 2) -->
						<div
							bind:this={posterEl}
							class="w-[360px] h-[480px] max-w-full border border-neutral-300 relative overflow-hidden select-none"
							style="background-color: {palette.bg}; color: {activePalette.primary};"
						>
							{@render posterBg()}
							<div class="relative z-10 w-full h-full p-6 flex flex-col justify-between">
							<!-- 顶部双栏 micro-copy -->
							<div class="grid grid-cols-[1fr_1.45fr] gap-5">
								<p class="text-[8.5px] leading-[1.55] line-clamp-6" style="color: {activePalette.faint};">
									{gameLabel} · {formatLabel} · 规模 {teamScaleText} · BO{boCount} · {feeShort} · {statusInfo.label}
								</p>
								<p class="text-[8.5px] leading-[1.55] line-clamp-5" style="color: {activePalette.faint};">
									{microCopy}
								</p>
							</div>

							<!-- 底部三栏锚点 -->
							<div class="grid grid-cols-[76px_1fr_92px] items-end gap-2.5">
								<!-- 左栏：斜体英文 + 副标 -->
								<div class="flex flex-col justify-between gap-7">
									<div class="font-mono italic text-[11px] leading-[1.1] tracking-[0.08em] uppercase" style="color: {activePalette.faint};">
										<div>{kickerLeft}</div>
										<div class="pl-2.5">OPEN</div>
										<div>CUP</div>
									</div>
									<div class="text-[11px] leading-[1.38] font-medium" style="color: {activePalette.primary};">
										<div>{formatLabel}</div>
										<div class="font-mono text-[10px]">{teamScaleText}</div>
										<div class="font-mono text-[10px]" style="color: {activePalette.muted};">BO{boCount} · {feeShort}</div>
									</div>
								</div>

								<!-- 中栏：# + 两行大标题 -->
								<div class="min-w-0 relative pt-4">
									<span
										class="font-mono font-light text-[22px] leading-none absolute -top-1 -left-2"
										style="color: {activePalette.accent};"
										aria-hidden="true"
									>#</span>
									<h2 class="font-black leading-[1.06] tracking-[-0.02em] break-words {titleParts.anchorSize}">
										<span class="block">{titleParts.line1}</span>
										{#if titleParts.line2}
											<span class="block">{titleParts.line2}</span>
										{/if}
									</h2>
								</div>

								<!-- 右栏：X 阵列 + QR + 日期 -->
								<div class="flex flex-col items-end justify-between gap-4">
									<div class="flex flex-col items-end gap-2">
										<div class="space-y-1" style="color: {activePalette.faint};">
											{@render crossRow(5, 9)}
											{@render crossRow(4, 9)}
										</div>
										{@render qrChip('w-12 h-12')}
									</div>
									<div class="text-right font-mono leading-tight w-full">
										<div class="text-[8px]" style="color: {activePalette.faint};">赛事时间</div>
										<div class="text-[11px] font-semibold tabular-nums mt-0.5" style="color: {activePalette.primary};">
											{dateMeta.year}.{dateMeta.startDot}<span class="text-[8px] font-normal">{dateMeta.startDow}</span>
										</div>
										{#if dateMeta.hasEnd}
											<div class="text-[11px] font-semibold tabular-nums whitespace-nowrap" style="color: {activePalette.primary};">
												\ {dateMeta.endDot}<span class="text-[8px] font-normal">{dateMeta.endDow}</span>
											</div>
										{:else}
											<div class="text-[10px] font-semibold tabular-nums whitespace-nowrap" style="color: {activePalette.muted};">
												\ BO{boCount} · {feeShort}
											</div>
										{/if}
									</div>
								</div>
							</div>
							</div>
						</div>
					{:else if posterPreset === 'diagonal'}
						<!-- 预设 3：对角落版 (Ref 3) -->
						<div
							bind:this={posterEl}
							class="w-[360px] h-[480px] max-w-full border border-neutral-300 relative overflow-hidden select-none"
							style="background-color: {palette.bg}; color: {activePalette.primary};"
						>
							{@render posterBg()}
							<div class="relative z-10 w-full h-full p-6 flex flex-col justify-between">
							<!-- 顶部对角：左上日期+X / 右上 micro-copy -->
							<div class="flex items-start justify-between gap-4">
								<div class="space-y-2.5 shrink-0">
									<div>
										<div class="flex items-center gap-1.5 leading-none">
											<span class="text-[8px] font-semibold leading-[1.15]" style="color: {activePalette.accent};">赛事<br />时间</span>
											<span class="font-mono text-[22px] font-medium tabular-nums tracking-tight" style="color: {activePalette.primary};">{dateMeta.year}</span>
										</div>
										<div class="font-mono text-[11px] tabular-nums mt-1 tracking-wide" style="color: {activePalette.primary};">
											{dateMeta.startDot}
											{#if dateMeta.hasEnd}
												<span class="mx-1" style="color: {activePalette.accent};">—</span>{dateMeta.endDot}
											{:else}
												<span class="mx-1" style="color: {activePalette.accent};">·</span>BO{boCount}
											{/if}
										</div>
									</div>
									<div class="space-y-1.5">
										<div style="color: {activePalette.primary};">{@render crossRow(7, 10)}</div>
										<div style="color: {activePalette.accent};">{@render crossRow(4, 10)}</div>
									</div>
								</div>
								<p class="text-[8px] leading-[1.55] max-w-[118px] text-right line-clamp-7" style="color: {activePalette.faint};">
									{microCopy}
								</p>
							</div>

							<!-- 底部区域：中左 kicker + 左下大标题 + 右下副标与 QR -->
							<div class="space-y-5">
								<div class="font-mono text-[17px] leading-[1.12] tracking-[0.14em] uppercase" style="color: {activePalette.faint};">
									<span class="block w-4 h-[2px] mb-1.5" style="background-color: {activePalette.accent};" aria-hidden="true"></span>
									<div>{kickerLeft}</div>
									<div class="pl-1">{kickerRight}</div>
								</div>

								<div class="flex items-end justify-between gap-3">
									<div class="min-w-0 flex-1">
										<h2 class="font-black leading-[1.06] tracking-[-0.02em] break-words {titleParts.diagSize}">
											<span class="block">{titleParts.line1}</span>
											{#if titleParts.line2}
												<span class="inline-block">{titleParts.line2}</span>
											{/if}
										</h2>
										<div class="mt-2 font-mono text-[11px] leading-snug" style="color: {activePalette.faint};">
											<span>{formatLabel}</span>
											<span class="mx-1.5" style="color: {activePalette.accent};">/</span>
											<span>{teamScaleText} · BO{boCount}</span>
										</div>
									</div>
									<div class="flex flex-col items-end gap-1.5 shrink-0">
										{@render qrChip('w-12 h-12')}
										<span class="font-mono text-[8px] tracking-wider" style="color: {activePalette.faint};">
											<span class="font-semibold" style="color: {activePalette.accent};">{feeShort}</span> · {statusInfo.label}
										</span>
									</div>
								</div>
							</div>
							</div>
						</div>
					{:else if posterPreset === 'staggered'}
						<!-- 预设 4：错位居中 (Ref 4) -->
						<div
							bind:this={posterEl}
							class="w-[360px] h-[480px] max-w-full border border-neutral-300 relative overflow-hidden select-none"
							style="background-color: {palette.bg}; color: {activePalette.primary};"
						>
							{@render posterBg()}
							<div class="relative z-10 w-full h-full p-6 flex flex-col justify-between">
							<!-- 上部居中错位标题集群 -->
							<div class="pt-5 flex flex-col items-center">
								<div class="w-full max-w-[290px]">
									<div class="text-center pl-8">
										<span class="font-black leading-none tracking-[-0.02em] {titleParts.stagSize}">{titleParts.top}</span>
									</div>
									<div class="flex items-start justify-between gap-2 mt-1.5">
										<div class="shrink-0">
											<span class="font-black leading-none tracking-[-0.02em] {titleParts.stagSize}">{titleParts.lead}</span>
										</div>
										<div class="flex-1 min-w-0 pt-1">
											<div class="font-mono text-[12px] leading-[1.15] tracking-[0.12em] uppercase" style="color: {activePalette.faint};">
												<span class="block w-3.5 h-[2px] mb-1" style="background-color: {activePalette.accent};" aria-hidden="true"></span>
												<div class="font-semibold" style="color: {activePalette.accent};">{kickerLeft}</div>
												<div class="truncate">{kickerRight}</div>
											</div>
											{#if titleParts.tail}
												<div class="font-black leading-none tracking-[-0.02em] mt-2 break-words {titleParts.stagSize}">
													{titleParts.tail}
												</div>
											{/if}
										</div>
									</div>
									<div class="mt-3 pl-5 text-[12px] leading-[1.35] font-medium" style="color: {activePalette.faint};">
										<div>{formatLabel}</div>
										<div class="pl-3 font-mono text-[11px]">{teamScaleText} · BO{boCount}</div>
									</div>
								</div>
							</div>

							<!-- 中下偏左：X 阵列 + 细长说明 -->
							<div class="space-y-3">
								<div class="space-y-1.5">
									<div style="color: {activePalette.primary};">{@render crossRow(7, 10)}</div>
									<div style="color: {activePalette.accent};">{@render crossRow(4, 10)}</div>
								</div>
								<p class="text-[8.5px] leading-[1.6] max-w-[125px] line-clamp-5" style="color: {activePalette.faint};">
									{microCopy}
								</p>
							</div>

							<!-- 底部日期条 + 右下角二维码 -->
							<div class="flex items-end justify-between gap-3 pt-2">
								<div class="font-mono text-[11px] tabular-nums leading-snug inline-flex items-center gap-1.5 flex-wrap" style="color: {activePalette.primary};">
									<span class="inline-block w-[5px] h-[5px] shrink-0" style="background-color: {activePalette.accent};" aria-hidden="true"></span>
									<span>
										<span style="color: {activePalette.muted};">赛事时间：</span>{dateMeta.year}.{dateMeta.startDot}<span class="text-[8.5px]">{dateMeta.startDow}</span>
										{#if dateMeta.hasEnd}
											<span class="mx-1" style="color: {activePalette.accent};">—</span>{dateMeta.endDot}<span class="text-[8.5px]">{dateMeta.endDow}</span>
										{/if}
									</span>
								</div>
								<div class="flex flex-col items-end gap-1 shrink-0">
									{@render qrChip('w-12 h-12')}
									<span class="font-mono text-[8px]" style="color: {activePalette.faint};">{feeShort}</span>
								</div>
							</div>
							</div>
						</div>
					{:else if posterPreset === 'zine'}
						<!-- 预设 5：画报分栏 (Zine Editorial Split) -->
						<div
							bind:this={posterEl}
							class="w-[360px] h-[480px] max-w-full border border-neutral-300 relative overflow-hidden select-none flex flex-col"
							style="background-color: {isInvertedBg ? '#0a0a0a' : palette.bg}; color: {activePalette.primary};"
						>
							<!-- 上部主视觉区 (~71%) -->
							<div class="relative flex-1 overflow-hidden">
								{#if bgImageUrl}
									<img
										src={bgImageUrl}
										alt=""
										crossorigin={bgImageUrl.startsWith('data:') ? undefined : 'anonymous'}
										onerror={() => {
											error('背景图加载失败');
											clearBgImage();
										}}
										class="absolute inset-0 w-full h-full object-cover"
										style={bgBlur > 0 ? `filter: blur(${bgBlur}px); transform: scale(1.06);` : undefined}
									/>
									<div
										class="absolute inset-0 pointer-events-none"
										style="background-color: {activePalette.washBg}; opacity: {Math.min(bgOverlay, 55) / 100};"
									></div>
								{:else}
									<!-- 孔版网点肌理底图 (Risograph halftone) -->
									<div
										class="absolute inset-0"
										style="background-color: {palette.bg}; background-image: radial-gradient({activePalette.primary} 0.95px, transparent 1.1px), radial-gradient({activePalette.primary} 0.55px, transparent 0.7px); background-size: 6px 6px, 4px 4px; background-position: 0 0, 2px 2px; opacity: 0.24;"
										aria-hidden="true"
									></div>
									<svg
										viewBox="0 0 360 340"
										class="absolute inset-0 w-full h-full pointer-events-none"
										preserveAspectRatio="xMidYMid slice"
										aria-hidden="true"
									>
										<defs>
											<pattern id="zine-dot-dense" width="5" height="5" patternUnits="userSpaceOnUse">
												<circle cx="2.5" cy="2.5" r="1.45" fill={activePalette.primary} />
											</pattern>
											<pattern id="zine-dot-mid" width="6" height="6" patternUnits="userSpaceOnUse">
												<circle cx="3" cy="3" r="1.05" fill={activePalette.primary} />
											</pattern>
											<radialGradient id="zine-fade-a" cx="46%" cy="62%" r="52%">
												<stop offset="0%" stop-color="white" stop-opacity="0.95" />
												<stop offset="55%" stop-color="white" stop-opacity="0.55" />
												<stop offset="100%" stop-color="white" stop-opacity="0" />
											</radialGradient>
											<radialGradient id="zine-fade-b" cx="72%" cy="32%" r="36%">
												<stop offset="0%" stop-color="white" stop-opacity="0.9" />
												<stop offset="65%" stop-color="white" stop-opacity="0.3" />
												<stop offset="100%" stop-color="white" stop-opacity="0" />
											</radialGradient>
											<mask id="zine-mask-a">
												<rect width="360" height="340" fill="url(#zine-fade-a)" />
											</mask>
											<mask id="zine-mask-b">
												<rect width="360" height="340" fill="url(#zine-fade-b)" />
											</mask>
										</defs>
										<rect width="360" height="340" fill="url(#zine-dot-dense)" mask="url(#zine-mask-a)" opacity="0.8" />
										<rect width="360" height="340" fill="url(#zine-dot-mid)" mask="url(#zine-mask-b)" opacity="0.6" />
										<!-- 精密套准几何靶心 / Swiss Bauhaus 装饰元素 -->
										<g transform="translate(262, 118)">
											<line x1="-68" y1="0" x2="68" y2="0" stroke={activePalette.primary} stroke-width="0.9" opacity="0.45" />
											<line x1="0" y1="-68" x2="0" y2="68" stroke={activePalette.primary} stroke-width="0.9" opacity="0.45" />
											<circle cx="0" cy="0" r="46" fill="none" stroke={activePalette.primary} stroke-width="1.25" opacity="0.85" />
											<circle cx="0" cy="0" r="30" fill="none" stroke={activePalette.primary} stroke-width="0.85" stroke-dasharray="3 3" opacity="0.65" />
											<circle cx="0" cy="0" r="10" fill={activePalette.primary} opacity="0.92" />
											<rect x="20" y="-38" width="16" height="16" fill={activePalette.accent} />
											<line x1="-38" y1="38" x2="42" y2="-42" stroke={activePalette.accent} stroke-width="1.6" />
											<rect x="-32" y="-32" width="6" height="6" fill="none" stroke={activePalette.primary} stroke-width="1.1" opacity="0.85" />
											<circle cx="0" cy="0" r="2.6" fill={palette.bg} />
										</g>
										<!-- 右侧精密标尺刻度 -->
										<g stroke={activePalette.primary} opacity="0.55">
											{#each Array(17) as _, ti}
												<line
													x1={ti % 4 === 0 ? 341 : 346}
													y1={56 + ti * 14}
													x2="352"
													y2={56 + ti * 14}
													stroke={ti % 4 === 0 ? activePalette.accent : activePalette.primary}
													stroke-width={ti % 4 === 0 ? 1.2 : 0.75}
												/>
											{/each}
										</g>
										<!-- 左下角微小套印坐标 -->
										<g transform="translate(18, 304)" stroke={activePalette.primary} stroke-width="1" opacity="0.65">
											<line x1="0" y1="8" x2="16" y2="8" />
											<line x1="8" y1="0" x2="8" y2="16" />
											<circle cx="8" cy="8" r="5" fill="none" />
											<rect x="22" y="5" width="6" height="6" fill={activePalette.accent} stroke="none" />
										</g>
									</svg>
								{/if}
								<!-- 左上角微小套印标记 -->
								<div
									class="absolute top-3 left-3.5 font-mono text-[8px] leading-[1.25] uppercase tracking-[0.16em]"
									style="color: {bgImageUrl ? '#ffffff' : activePalette.primary}; opacity: 0.78;"
								>
									<div>{kickerLeft}</div>
									<div>{dateMeta.year}.{dateMeta.startDot}</div>
								</div>
								<!-- 右上角赛制坐标标记 -->
								<div
									class="absolute top-3 right-3.5 text-right font-mono text-[8px] leading-[1.25] uppercase tracking-[0.14em]"
									style="color: {bgImageUrl ? '#ffffff' : activePalette.primary}; opacity: 0.72;"
								>
									<div>BO{boCount} · {maxTeams}T</div>
									<div style="color: {bgImageUrl ? 'rgba(255,255,255,0.85)' : activePalette.accent};">{formatEnMap[tournament?.format] ?? 'OPEN'}</div>
								</div>
							</div>

							<!-- 下部三栏编辑底栏 (~29%) -->
							<div
								class="shrink-0 h-[136px] px-4 py-3.5 grid grid-cols-[1.32fr_0.92fr_1fr] items-stretch gap-0"
								style="background-color: {isInvertedBg ? '#0a0a0a' : palette.bg}; color: {activePalette.primary};"
							>
								<!-- 左栏：满高满宽紧凑主标题（英文 Anton / 中文思源黑体 Heavy） -->
								<div class="pr-2.5 flex items-stretch overflow-hidden h-full">
									{#if isLatinTitle && titleParts.cLen <= 9}
										<svg
											viewBox="0 0 132 108"
											class="w-full h-full block"
											preserveAspectRatio="none"
											role="img"
											aria-label={rawName}
										>
											<text
												x="0"
												y="96"
												font-size="96"
												font-weight="400"
												letter-spacing="-1"
												textLength="130"
												lengthAdjust="spacingAndGlyphs"
												fill={activePalette.primary}
												font-family="'Anton', sans-serif"
											>
												{rawName.toUpperCase()}
											</text>
										</svg>
									{:else if isLatinTitle}
										<svg
											viewBox="0 0 132 108"
											class="w-full h-full block"
											preserveAspectRatio="none"
											role="img"
											aria-label={rawName}
										>
											<text
												x="0"
												y="48"
												font-size="50"
												font-weight="400"
												letter-spacing="-0.5"
												textLength="130"
												lengthAdjust="spacingAndGlyphs"
												fill={activePalette.primary}
												font-family="'Anton', sans-serif"
											>
												{titleParts.line1.toUpperCase()}
											</text>
											<text
												x="0"
												y="102"
												font-size="50"
												font-weight="400"
												letter-spacing="-0.5"
												textLength="130"
												lengthAdjust="spacingAndGlyphs"
												fill={activePalette.primary}
												font-family="'Anton', sans-serif"
											>
												{titleParts.line2.toUpperCase()}
											</text>
										</svg>
									{:else if titleParts.cLen <= 3}
										<svg
											viewBox="0 0 132 108"
											class="w-full h-full block"
											preserveAspectRatio="none"
											role="img"
											aria-label={rawName}
										>
											<text
												x="0"
												y="96"
												font-size="94"
												font-weight="900"
												textLength="130"
												lengthAdjust="spacingAndGlyphs"
												fill={activePalette.primary}
												font-family="'Anton', 'Noto Sans SC Variable', 'PingFang SC', sans-serif"
											>
												{rawName}
											</text>
										</svg>
									{:else}
										<svg
											viewBox="0 0 132 108"
											class="w-full h-full block"
											preserveAspectRatio="none"
											role="img"
											aria-label={rawName}
										>
											<text
												x="0"
												y="48"
												font-size="49"
												font-weight="900"
												textLength="130"
												lengthAdjust="spacingAndGlyphs"
												fill={activePalette.primary}
												font-family="'Anton', 'Noto Sans SC Variable', 'PingFang SC', sans-serif"
											>
												{titleParts.line1}
											</text>
											<text
												x="0"
												y="102"
												font-size="49"
												font-weight="900"
												textLength="130"
												lengthAdjust="spacingAndGlyphs"
												fill={activePalette.primary}
												font-family="'Anton', 'Noto Sans SC Variable', 'PingFang SC', sans-serif"
											>
												{titleParts.line2}
											</text>
										</svg>
									{/if}
								</div>

								<!-- 中栏：套准十字线框 + 核心规格 -->
								<div class="relative px-2 py-1.5 flex flex-col justify-between">
									<!-- 四边细线与四角十字套准符号 -->
									<span class="absolute top-0 left-0 right-0 h-px" style="background-color: {activePalette.hairline}; opacity: 0.35;" aria-hidden="true"></span>
									<span class="absolute bottom-0 left-0 right-0 h-px" style="background-color: {activePalette.hairline}; opacity: 0.35;" aria-hidden="true"></span>
									<span class="absolute top-0 bottom-0 left-0 w-px" style="background-color: {activePalette.hairline}; opacity: 0.35;" aria-hidden="true"></span>
									<span class="absolute top-0 bottom-0 right-0 w-px" style="background-color: {activePalette.hairline}; opacity: 0.35;" aria-hidden="true"></span>
									<span class="absolute -top-[4px] -left-[3px] font-mono text-[8px] leading-none" style="color: {activePalette.accent}; opacity: 0.85;" aria-hidden="true">+</span>
									<span class="absolute -top-[4px] -right-[3px] font-mono text-[8px] leading-none" style="color: {activePalette.accent}; opacity: 0.85;" aria-hidden="true">+</span>
									<span class="absolute -bottom-[4px] -left-[3px] font-mono text-[8px] leading-none" style="color: {activePalette.accent}; opacity: 0.85;" aria-hidden="true">+</span>
									<span class="absolute -bottom-[4px] -right-[3px] font-mono text-[8px] leading-none" style="color: {activePalette.accent}; opacity: 0.85;" aria-hidden="true">+</span>

									<div class="font-mono text-[7.5px] leading-[1.4] space-y-0.5" style="color: {activePalette.primary};">
										<div class="font-semibold truncate">{gameLabel}</div>
										<div class="truncate" style="color: {activePalette.muted};">{formatLabel}</div>
										<div class="tabular-nums" style="color: {activePalette.muted};">{teamScaleText}</div>
										<div class="tabular-nums" style="color: {activePalette.muted};">BO{boCount} · {feeShort}</div>
									</div>
									<div class="font-mono text-[7.5px] tabular-nums leading-none" style="color: {activePalette.faint};">
										{dateMeta.year}.{dateMeta.startDot}
									</div>
								</div>

								<!-- 右栏：清晰指令文案 + 状态与二维码 -->
								<div class="relative pl-2.5 py-1.5 flex flex-col justify-between">
									<span class="absolute top-0 left-0 right-0 h-px" style="background-color: {activePalette.hairline}; opacity: 0.35;" aria-hidden="true"></span>
									<span class="absolute bottom-0 left-0 right-0 h-px" style="background-color: {activePalette.hairline}; opacity: 0.35;" aria-hidden="true"></span>
									<div>
										<div class="flex items-center gap-1 font-mono text-[7px] font-semibold uppercase tracking-[0.14em]" style="color: {activePalette.accent};">
											<span class="inline-block w-[4px] h-[4px] shrink-0" style="background-color: {activePalette.accent};" aria-hidden="true"></span>
											<span>{tournament?.status === 'completed' ? 'FINAL ARCHIVE' : 'LIVE BRACKET'}</span>
										</div>
										<p class="text-[8px] leading-[1.4] mt-1 font-medium" style="color: {activePalette.primary};">
											{tournament?.status === 'completed' ? '扫码回顾完整赛程' : '扫码查看实时赛程'}
											<br />
											<span style="color: {activePalette.muted};">{tournament?.status === 'completed' ? '与最终战绩' : '与对阵详情'}</span>
										</p>
									</div>
									<div class="flex items-end justify-between gap-1.5">
										<div class="font-mono text-[7.5px] leading-[1.25] min-w-0">
											<div class="font-semibold truncate" style="color: {activePalette.primary};">{statusInfo.label}</div>
											<div class="tabular-nums font-semibold" style="color: {activePalette.accent};">{feeShort}</div>
										</div>
										{@render qrChip('w-11 h-11')}
									</div>
								</div>
							</div>
						</div>
					{:else}
						<!-- 预设 6：经典网格 (Classic) -->
						<div
							bind:this={posterEl}
							class="w-[340px] max-w-full border-2 overflow-hidden relative"
							style="background-color: {palette.bg}; color: {activePalette.primary}; border-color: {isInvertedBg || posterPalette === 'cobalt' ? activePalette.hairline : '#0a0a0a'}; background-image: linear-gradient(to right, {palette.gridLine} 1px, transparent 1px), linear-gradient(to bottom, {palette.gridLine} 1px, transparent 1px); background-size: 20px 20px;"
						>
							{@render posterBg()}
							<div class="relative z-10">
							<div class="h-1.5 w-full" style="background-color: {activePalette.accent};"></div>
							<div class="p-5 space-y-5">
								<!-- Brand & Status -->
								<div class="flex items-center justify-between gap-2">
									<span class="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.2em]">
										<Trophy size={13} style="color: {activePalette.accent};" class="shrink-0" aria-hidden="true" />
										TOURNIX
									</span>
									<span
										class="text-[11px] font-black px-2 py-0.5 border"
										style="border-color: {activePalette.accent}; background-color: {activePalette.accent}; color: #ffffff;"
									>
										{statusInfo.label}
									</span>
								</div>

								<!-- Title -->
								<div>
									<div class="text-[11px] font-bold uppercase tracking-widest mb-1.5" style="color: {activePalette.muted};">
										{gameLabel}
									</div>
									<h2 class="font-black text-2xl leading-tight tracking-tight break-words">
										{rawName}
									</h2>
								</div>

								<!-- 2x2 Info Grid -->
								<div
									class="grid grid-cols-2 border"
									style="border-color: {activePalette.hairline}; background-color: {posterPalette === 'dark' || isInvertedBg ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.88)'};"
								>
									<div class="p-3 border-r border-b" style="border-color: {activePalette.hairline};">
										<div class="text-[11px] font-bold uppercase tracking-widest" style="color: {activePalette.muted};">赛制</div>
										<div class="font-black text-sm mt-0.5">{formatLabel}</div>
									</div>
									<div class="p-3 border-b" style="border-color: {activePalette.hairline};">
										<div class="text-[11px] font-bold uppercase tracking-widest" style="color: {activePalette.muted};">规模</div>
										<div class="font-black text-sm mt-0.5 tabular-nums">{teamScaleText}</div>
									</div>
									<div class="p-3 border-r" style="border-color: {activePalette.hairline};">
										<div class="text-[11px] font-bold uppercase tracking-widest" style="color: {activePalette.muted};">局数</div>
										<div class="font-black text-sm mt-0.5 tabular-nums">BO{boCount}</div>
									</div>
									<div class="p-3">
										<div class="text-[11px] font-bold uppercase tracking-widest" style="color: {activePalette.muted};">报名费</div>
										<div class="font-black text-sm mt-0.5 tabular-nums" style="color: {entryFee > 0 ? activePalette.accent : activePalette.primary};">{feeShort}</div>
									</div>
								</div>

								<!-- QR Footer -->
								<div class="flex items-center gap-3.5 pt-2 border-t" style="border-color: {activePalette.hairline};">
									{@render qrChip('w-[74px] h-[74px]')}
									<div class="min-w-0">
										<div class="font-black text-sm leading-snug">扫码查看赛程</div>
										<div class="font-black text-sm leading-snug" style="color: {activePalette.accent};">立即报名参赛</div>
										{#if shareHost}
											<div class="text-[11px] font-mono mt-1.5 truncate" style="color: {activePalette.muted};">{shareHost}</div>
										{/if}
									</div>
								</div>
							</div>
							</div>
						</div>
					{/if}
				</div>

				<!-- 控制区 -->
				<div class="space-y-5">
					<!-- 排版预设：6 个缩略线框图 -->
					<div>
						<div class="flex items-center justify-between mb-2">
							<span class="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">排版</span>
							<span class="text-xs font-semibold text-black">{PRESETS.find((p) => p.id === posterPreset)?.label}</span>
						</div>
						<div class="grid grid-cols-6 gap-1.5" role="group" aria-label="排版预设">
							{#each PRESETS as p}
								<button
									type="button"
									aria-pressed={posterPreset === p.id}
									aria-label={p.label}
									title={p.label}
									onclick={() => (posterPreset = p.id)}
									class="aspect-[3/4] border p-1.5 flex items-center justify-center transition-colors {posterPreset === p.id ? 'border-2 border-black bg-neutral-50' : 'border-neutral-300 bg-white hover:border-black'}"
								>
									{#if p.id === 'frame'}
										<svg viewBox="0 0 30 40" class="w-full h-full" fill="none" stroke="currentColor">
											<rect x="2" y="3" width="10" height="5" fill="currentColor" opacity="0.2" stroke="none" />
											<line x1="25" y1="3" x2="25" y2="12" stroke-width="1.5" />
											<line x1="21" y1="6" x2="21" y2="15" stroke-width="1.5" />
											<rect x="2" y="16" width="20" height="9" stroke-width="0.9" />
											<rect x="1" y="15" width="2" height="2" fill="white" stroke-width="0.7" />
											<rect x="21" y="15" width="2" height="2" fill="white" stroke-width="0.7" />
											<rect x="1" y="24" width="2" height="2" fill="white" stroke-width="0.7" />
											<rect x="21" y="24" width="2" height="2" fill="white" stroke-width="0.7" />
											<rect x="16" y="28" width="11" height="2" fill="currentColor" opacity="0.35" stroke="none" />
											<line x1="2" y1="35" x2="10" y2="35" stroke-width="1.3" stroke-dasharray="1.5 1.5" />
											<rect x="22" y="32" width="6" height="6" fill="currentColor" opacity="0.8" stroke="none" />
										</svg>
									{:else if p.id === 'anchor'}
										<svg viewBox="0 0 30 40" class="w-full h-full" fill="none" stroke="currentColor">
											<rect x="2" y="3" width="9" height="6" fill="currentColor" opacity="0.2" stroke="none" />
											<rect x="13" y="3" width="15" height="5" fill="currentColor" opacity="0.2" stroke="none" />
											<rect x="2" y="27" width="6" height="4" fill="currentColor" opacity="0.3" stroke="none" />
											<rect x="2" y="33" width="6" height="5" fill="currentColor" opacity="0.6" stroke="none" />
											<rect x="10" y="26" width="10" height="12" fill="currentColor" opacity="0.9" stroke="none" />
											<rect x="22" y="27" width="6" height="6" fill="currentColor" opacity="0.7" stroke="none" />
											<rect x="22" y="35" width="6" height="3" fill="currentColor" opacity="0.35" stroke="none" />
										</svg>
									{:else if p.id === 'diagonal'}
										<svg viewBox="0 0 30 40" class="w-full h-full" fill="none" stroke="currentColor">
											<rect x="2" y="3" width="11" height="5" fill="currentColor" opacity="0.85" stroke="none" />
											<line x1="2" y1="10" x2="10" y2="10" stroke-width="1.2" stroke-dasharray="1.5 1.5" />
											<rect x="18" y="3" width="10" height="6" fill="currentColor" opacity="0.2" stroke="none" />
											<rect x="2" y="23" width="10" height="3" fill="currentColor" opacity="0.3" stroke="none" />
											<rect x="2" y="28" width="17" height="10" fill="currentColor" opacity="0.9" stroke="none" />
											<rect x="22" y="32" width="6" height="6" fill="currentColor" opacity="0.75" stroke="none" />
										</svg>
									{:else if p.id === 'staggered'}
										<svg viewBox="0 0 30 40" class="w-full h-full" fill="none" stroke="currentColor">
											<rect x="9" y="4" width="12" height="5" fill="currentColor" opacity="0.9" stroke="none" />
											<rect x="5" y="10" width="6" height="6" fill="currentColor" opacity="0.9" stroke="none" />
											<rect x="13" y="10" width="8" height="3" fill="currentColor" opacity="0.3" stroke="none" />
											<rect x="13" y="14" width="12" height="5" fill="currentColor" opacity="0.9" stroke="none" />
											<line x1="2" y1="26" x2="11" y2="26" stroke-width="1.2" stroke-dasharray="1.5 1.5" />
											<rect x="2" y="29" width="8" height="4" fill="currentColor" opacity="0.2" stroke="none" />
											<rect x="2" y="35" width="15" height="2.5" fill="currentColor" opacity="0.7" stroke="none" />
											<rect x="22" y="32" width="6" height="6" fill="currentColor" opacity="0.8" stroke="none" />
										</svg>
									{:else if p.id === 'zine'}
										<svg viewBox="0 0 30 40" class="w-full h-full" fill="none" stroke="currentColor">
											<rect x="2" y="2" width="26" height="25" fill="currentColor" opacity="0.18" stroke="none" />
											<circle cx="21" cy="11" r="4.5" stroke-width="0.9" opacity="0.85" />
											<line x1="15" y1="11" x2="27" y2="11" stroke-width="0.6" opacity="0.6" />
											<line x1="21" y1="5" x2="21" y2="17" stroke-width="0.6" opacity="0.6" />
											<circle cx="21" cy="11" r="1.4" fill="currentColor" stroke="none" />
											<rect x="2" y="29" width="10" height="9" fill="currentColor" opacity="0.9" stroke="none" />
											<line x1="13" y1="29" x2="28" y2="29" stroke-width="0.6" opacity="0.5" />
											<line x1="13" y1="38" x2="28" y2="38" stroke-width="0.6" opacity="0.5" />
											<line x1="13" y1="29" x2="13" y2="38" stroke-width="0.6" opacity="0.5" />
											<line x1="20" y1="29" x2="20" y2="38" stroke-width="0.6" opacity="0.5" />
											<rect x="14.5" y="31" width="4" height="3" fill="currentColor" opacity="0.35" stroke="none" />
											<rect x="23" y="32.5" width="4.5" height="4.5" fill="currentColor" opacity="0.85" stroke="none" />
										</svg>
									{:else}
										<svg viewBox="0 0 30 40" class="w-full h-full" fill="none" stroke="currentColor">
											<rect x="1" y="1" width="28" height="38" stroke-width="0.9" />
											<rect x="1" y="1" width="28" height="3" fill="currentColor" stroke="none" />
											<rect x="4" y="8" width="22" height="5" fill="currentColor" opacity="0.9" stroke="none" />
											<rect x="4" y="16" width="22" height="12" stroke-width="0.8" />
											<line x1="15" y1="16" x2="15" y2="28" stroke-width="0.8" />
											<line x1="4" y1="22" x2="26" y2="22" stroke-width="0.8" />
											<rect x="4" y="31" width="6" height="6" fill="currentColor" opacity="0.85" stroke="none" />
											<rect x="12" y="32" width="13" height="2" fill="currentColor" opacity="0.4" stroke="none" />
											<rect x="12" y="35" width="9" height="2" fill="currentColor" opacity="0.25" stroke="none" />
										</svg>
									{/if}
								</button>
							{/each}
						</div>
					</div>

					<!-- 配色：3 个方色块 -->
					<div>
						<div class="flex items-center justify-between mb-2">
							<span class="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">配色</span>
							<span class="text-xs font-semibold text-black">{palette.label}</span>
						</div>
						<div class="flex items-center gap-2" role="group" aria-label="配色方案">
							{#each (Object.keys(PALETTES) as PosterPalette[]) as key}
								<button
									type="button"
									aria-pressed={posterPalette === key}
									aria-label={PALETTES[key].label}
									title={PALETTES[key].label}
									onclick={() => (posterPalette = key)}
									class="w-10 h-10 border flex items-center justify-center transition-colors {posterPalette === key ? 'border-2 border-black ring-1 ring-black ring-offset-2' : 'border-neutral-300 hover:border-black'}"
									style="background-color: {PALETTES[key].swatchBg};"
								>
									<span class="w-3 h-3" style="background-color: {PALETTES[key].swatchFg};"></span>
								</button>
							{/each}
						</div>
					</div>

					<!-- 背景图 -->
					<div class="space-y-2">
						<div class="flex items-center justify-between gap-2">
							<span class="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500">背景</span>
							{#if bgImageUrl}
								<div class="flex items-center gap-1.5 min-w-0">
									<span class="text-xs font-medium text-neutral-700 truncate max-w-[140px]" title={bgImageName}>{bgImageName}</span>
									<button
										type="button"
										onclick={clearBgImage}
										aria-label="清除背景图"
										title="清除背景图"
										class="w-5 h-5 inline-flex items-center justify-center border border-neutral-300 text-neutral-500 hover:border-black hover:text-black transition-colors shrink-0"
									>
										<X size={11} aria-hidden="true" />
									</button>
								</div>
							{/if}
						</div>
						<input
							bind:this={bgInputEl}
							type="file"
							accept="image/*"
							onchange={handleBgFile}
							class="hidden"
							aria-label="上传海报背景图"
						/>
						<div class="flex items-center gap-2">
							<button
								type="button"
								onclick={() => bgInputEl?.click()}
								class="flex-1 py-2 px-3 bg-white text-black font-semibold text-xs border border-neutral-300 hover:border-black transition-colors inline-flex items-center justify-center gap-1.5"
							>
								<ImagePlus size={14} class="shrink-0" aria-hidden="true" />
								{bgImageUrl ? '更换背景图' : '上传背景图'}
							</button>
							{#if tournamentCover}
								<button
									type="button"
									onclick={useTournamentCover}
									title="使用赛事封面"
									aria-label="使用赛事封面"
									class="py-2 px-3 bg-white text-black font-semibold text-xs border border-neutral-300 hover:border-black transition-colors inline-flex items-center justify-center gap-1.5 shrink-0"
								>
									<ImageIcon size={14} class="shrink-0" aria-hidden="true" />
									封面
								</button>
							{/if}
						</div>
						{#if bgImageUrl}
							<div class="border border-neutral-200 bg-neutral-50 p-2.5 space-y-2">
								<label class="flex items-center gap-2.5" title="遮罩浓度">
									<Layers size={13} class="text-neutral-500 shrink-0" aria-hidden="true" />
									<input
										type="range"
										min="0"
										max="85"
										step="5"
										bind:value={bgOverlay}
										aria-label="背景遮罩浓度"
										class="flex-1 accent-black h-1.5 cursor-pointer"
									/>
									<span class="font-mono text-[11px] text-neutral-600 tabular-nums w-8 text-right shrink-0">{bgOverlay}%</span>
								</label>
								<label class="flex items-center gap-2.5" title="背景模糊">
									<Droplets size={13} class="text-neutral-500 shrink-0" aria-hidden="true" />
									<input
										type="range"
										min="0"
										max="8"
										step="1"
										bind:value={bgBlur}
										aria-label="背景模糊度"
										class="flex-1 accent-black h-1.5 cursor-pointer"
									/>
									<span class="font-mono text-[11px] text-neutral-600 tabular-nums w-8 text-right shrink-0">{bgBlur}px</span>
								</label>
								<button
									type="button"
									aria-pressed={bgInvertText}
									aria-label="文字反白"
									title="文字反白"
									onclick={() => (bgInvertText = !bgInvertText)}
									class="w-full py-1.5 px-2.5 text-xs font-semibold border transition-colors inline-flex items-center justify-center gap-1.5 {bgInvertText ? 'bg-black text-white border-black' : 'bg-white text-neutral-700 border-neutral-300 hover:border-black'}"
								>
									<Contrast size={13} class="shrink-0" aria-hidden="true" />
									文字反白
								</button>
							</div>
						{/if}
					</div>

					<div class="space-y-2 pt-1">
						<button
							type="button"
							onclick={downloadPoster}
							disabled={exporting || !qrDataUrl}
							class="w-full py-2.5 px-4 bg-black text-white font-semibold text-sm border border-black hover:bg-accent hover:border-accent disabled:opacity-50 transition-colors duration-150 inline-flex items-center justify-center gap-2"
						>
							<Download size={15} class="shrink-0" aria-hidden="true" />
							{exporting ? '正在导出...' : '下载 PNG'}
						</button>
						<div class="grid grid-cols-2 gap-2">
							<button
								type="button"
								onclick={copyPromoText}
								class="py-2 px-3 bg-white text-black font-semibold text-xs border border-black hover:bg-neutral-100 transition-colors duration-150 inline-flex items-center justify-center gap-1.5"
							>
								<MessageSquareText size={14} class="shrink-0" aria-hidden="true" />
								文案
							</button>
							<button
								type="button"
								onclick={copyLink}
								class="py-2 px-3 bg-white text-black font-semibold text-xs border border-black hover:bg-neutral-100 transition-colors duration-150 inline-flex items-center justify-center gap-1.5"
							>
								<Copy size={14} class="shrink-0" aria-hidden="true" />
								链接
							</button>
						</div>
					</div>

					{#if shareUrl}
						<div class="border border-neutral-300 bg-neutral-50 px-3 py-2">
							<div class="text-[11px] font-mono text-neutral-600 break-all">{shareUrl}</div>
						</div>
					{/if}
				</div>
			</div>
		</div>
	</div>
{/if}
