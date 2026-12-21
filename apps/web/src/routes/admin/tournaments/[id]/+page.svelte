<script lang="ts">
	import { api } from '$lib/api/client';
	import { ArrowRight, Check, Circle, QrCode, Image as ImageIcon, Video as VideoIcon, Ticket as TicketIcon, Handshake as HandshakeIcon, ClipboardList as ClipboardListIcon, ScrollText as ScrollTextIcon, Pencil as PencilIcon, Radio, Copy, ExternalLink, Share2 } from 'lucide-svelte';
	import QRCode from 'qrcode';
	import { untrack } from 'svelte';
	import Button from '$lib/components/Button.svelte';
	import BackLink from '$lib/components/BackLink.svelte';
	import Input from '$lib/components/Input.svelte';
	import Label from '$lib/components/Label.svelte';
	import Select from '$lib/components/Select.svelte';
	import SeedRankingPanel from '$lib/components/SeedRankingPanel.svelte';
	import SharePosterModal from '$lib/components/SharePosterModal.svelte';
	import { FORMAT_MAP, TOURNAMENT_STATUS_MAP, REGISTRATION_STATUS_MAP } from '$lib/constants/tournament';
	import StatusBadge from '$lib/components/StatusBadge.svelte';
	import PanelHeader from '$lib/components/PanelHeader.svelte';
	import { success, error } from '$lib/stores/toast.svelte';

	let { data } = $props();
	let generating = $state(false);
	let bannerOpen = $state(false);
	let settingsCard = $state<HTMLDivElement>();
	let bannerUrl = $state(untrack(() => data.tournament?.coverImage ?? data.tournament?.cover_image ?? ''));

	// 基本信息（draft 阶段可编辑，PUT /tournaments/:id — snake_case schema）
	let basicOpen = $state(false);
	let basicSaving = $state(false);
	let basicName = $state(untrack(() => data.tournament?.name ?? ''));
	let basicGame = $state(untrack(() => data.tournament?.game ?? ''));
	let basicFormat = $state(untrack(() => data.tournament?.format ?? 'single_elim'));
	let basicMaxTeams = $state(untrack(() => data.tournament?.maxTeams ?? data.tournament?.max_teams ?? 8));
	let basicTeamSize = $state(untrack(() => data.tournament?.teamSize ?? data.tournament?.team_size ?? 5));
	let basicBoCount = $state(untrack(() => data.tournament?.boCount ?? data.tournament?.bo_count ?? 3));
	let basicThirdPlace = $state(untrack(() => data.tournament?.thirdPlace ?? data.tournament?.third_place ?? false));
	const basicFormats = [
		{ value: 'single_elim', label: '单败淘汰' },
		{ value: 'double_elim', label: '双败淘汰' },
		{ value: 'round_robin', label: '循环联赛' },
		{ value: 'swiss', label: '瑞士轮' },
	];

	function openBasic() {
		basicName = untrack(() => data.tournament?.name ?? '');
		basicGame = untrack(() => data.tournament?.game ?? '');
		basicFormat = untrack(() => data.tournament?.format ?? 'single_elim');
		basicMaxTeams = untrack(() => data.tournament?.maxTeams ?? data.tournament?.max_teams ?? 8);
		basicTeamSize = untrack(() => data.tournament?.teamSize ?? data.tournament?.team_size ?? 5);
		basicBoCount = untrack(() => data.tournament?.boCount ?? data.tournament?.bo_count ?? 3);
		basicThirdPlace = untrack(() => data.tournament?.thirdPlace ?? data.tournament?.third_place ?? false);
		basicOpen = true;
	}

	async function saveBasic() {
		basicSaving = true;
		try {
			// 只提交页面这一栏可编辑的字段（snake_case，与 PUT /tournaments/:id 对齐）；
			// 未编辑的字段（description/rules/cover/…）不带入，避免回传只读 API 实体。
			const updated = await api.put<any>(`/tournaments/${data.tournament.id}`, {
				name: basicName,
				game: basicGame,
				format: basicFormat,
				max_teams: Number(basicMaxTeams),
				team_size: Number(basicTeamSize),
				bo_count: Number(basicBoCount),
				third_place: basicThirdPlace,
			});
			data.tournament = { ...data.tournament, ...updated };
			basicOpen = false;
			success('基本信息已保存');
		} catch (e: any) {
			error(e.message || '保存失败');
		} finally {
			basicSaving = false;
		}
	}

	// 报名审核
	let registrations = $state<any[]>([]);
	let regLoaded = $state(false);
	let reviewing = $state<string | null>(null);

	// 签到管理
	let checkins = $state<any>({ teams: [], stats: { total: 0, checked: 0 } });
	const checkinMeta = $derived(`${checkins.stats.checked}/${checkins.stats.total}`);
	let checkinLoaded = $state(false);
	let checkinToggling = $state<string | null>(null);

	async function loadCheckins() {
		try {
			const res = await api.get<any>(`/tournaments/${data.tournament.id}/checkins`);
			checkins = res ?? { teams: [], stats: { total: 0, checked: 0 } };
			checkinLoaded = true;
		} catch { /* ignore */ }
	}

	async function toggleCheckin(teamId: string) {
		checkinToggling = teamId;
		try {
			await api.post(`/tournaments/${data.tournament.id}/checkins/team/${teamId}`);
			await loadCheckins();
		} catch (e: any) {
			error(e.message);
		} finally {
			checkinToggling = null;
		}
	}

	$effect(() => {
		if (data.tournament && !checkinLoaded) loadCheckins();
	});

	// 签到二维码（单码：所有队伍扫同一个码）
	let qrOpen = $state(false);
	let qrUrl = $state('');

	async function showQr() {
		const url = `${window.location.origin}/tournaments/${data.tournament.id}/checkin`;
		const dataUrl = await QRCode.toDataURL(url, { width: 220, margin: 1 });
		qrUrl = dataUrl;
		qrOpen = true;
	}

	// 手动种子排位（面板组件化）
	let seedPanelOpen = $state(false);

	async function loadRegistrations() {
		try {
			const res = await api.get<any[]>(`/tournaments/${data.tournament.id}/registrations`);
			registrations = Array.isArray(res) ? res : [];
			regLoaded = true;
		} catch { /* ignore */ }
	}

	$effect(() => {
		if (data.tournament?.status === 'draft' && !regLoaded) loadRegistrations();
	});

	const pendingRegs = $derived(registrations.filter((r) => r.status === 'pending'));

	async function approveRegistration(rid: string) {
		reviewing = rid;
		try {
			await api.post(`/tournaments/${data.tournament.id}/registrations/${rid}/approve`);
			success('报名已通过');
			await loadRegistrations();
		} catch (e: any) {
			error(e.message);
		} finally {
			reviewing = null;
		}
	}

	async function rejectRegistration(rid: string) {
		const note = prompt('拒绝原因（可选）：');
		if (note === null) return;
		reviewing = rid;
		try {
			await api.post(`/tournaments/${data.tournament.id}/registrations/${rid}/reject`, { note });
			success('报名已拒绝');
			await loadRegistrations();
		} catch (e: any) {
			error(e.message);
		} finally {
			reviewing = null;
		}
	}


	/** 打开种子排位面板 */
	function openSeedPanel() {
		seedPanelOpen = true;
	}

	async function generateBracket() {
		generating = true;
		try {
			await api.post(`/tournaments/${data.tournament.id}/generate`, { seed_by: 'random' });
			success('赛程生成成功');
			setTimeout(() => window.location.reload(), 600);
		} catch (e: any) {
			error(e.message);
		} finally {
			generating = false;
		}
	}

	async function resetBracket() {
		if (!confirm('确定要重置赛程吗？所有已生成的比赛和比分将被清除，赛事回到草稿状态。')) return;
		generating = true;
		try {
			await api.post(`/tournaments/${data.tournament.id}/reset`);
			success('赛程已重置');
			setTimeout(() => window.location.reload(), 600);
		} catch (e: any) {
			error(e.message);
		} finally {
			generating = false;
		}
	}

	async function saveBanner() {
		try {
			// 只回传页面可编辑字段，且与 tournaments PUT 的 snake_case schema 对齐，
			// 不盲目回传只读 API 实体（避免把后端返回的 camelCase 字段塞进更新请求）。
			const updated = await api.put<any>(`/tournaments/${data.tournament.id}`, {
				cover_image: bannerUrl || null,
			});
			data.tournament = { ...data.tournament, ...updated };
			bannerOpen = false;
			success('Banner 已更新');
		} catch (e: any) {
			error(e.message);
		}
	}

	let livePanelOpen = $state(false);
	let liveInput = $state(untrack(() => data.tournament?.liveUrl ?? data.tournament?.live_url ?? ''));
	const liveUrlValue = $derived(data.tournament?.liveUrl ?? data.tournament?.live_url ?? '');

	async function saveLive() {
		try {
			const updated = await api.put<any>(`/tournaments/${data.tournament.id}/live`, { live_url: liveInput });
			data.tournament = { ...data.tournament, ...updated };
			livePanelOpen = false;
			success('直播配置已保存');
		} catch (e: any) {
			error(e.message);
		}
	}

	async function clearLive() {
		liveInput = '';
		await saveLive();
	}

	// 报名费
	let feeInput = $state(untrack(() => data.tournament?.entryFee ?? data.tournament?.entry_fee ?? 0));
	const entryFeeValue = $derived(data.tournament?.entryFee ?? data.tournament?.entry_fee ?? 0);

	// 赞助商与 Banner 广告位
	interface SponsorItem { name: string; logoUrl: string; url: string }
	let sponsorPanelOpen = $state(false);
	let bannerInput = $state(untrack(() => data.tournament?.bannerUrl ?? data.tournament?.banner_url ?? ''));
	let bannerPreviewError = $state(false);
	let brokenSponsorPreviews = $state<Record<string, boolean>>({});
	$effect(() => {
		bannerInput;
		bannerPreviewError = false;
	});
	const bannerUrlValue = $derived(data.tournament?.bannerUrl ?? data.tournament?.banner_url ?? '');
	let sponsorsInput = $state<SponsorItem[]>(
		untrack(() => (data.tournament?.sponsors ?? []).map((s: any) => ({ name: s?.name ?? '', logoUrl: s?.logoUrl ?? s?.logo_url ?? '', url: s?.url ?? '' })))
	);
	const sponsorCount = $derived(sponsorsInput.filter((s) => s.name.trim()).length);

	async function saveSponsors() {
		try {
			const updated = await api.put<any>(`/tournaments/${data.tournament.id}/sponsors`, {
				banner_url: bannerInput || null,
				sponsors: sponsorsInput.filter((s) => s.name.trim()),
			});
			data.tournament = { ...data.tournament, ...updated };
			sponsorPanelOpen = false;
			success('赞助商与 Banner 已保存');
		} catch (e: any) {
			error(e.message);
		}
	}

	async function clearSponsors() {
		bannerInput = '';
		sponsorsInput = [];
		await saveSponsors();
	}

	function addSponsor() {
		sponsorsInput = [...sponsorsInput, { name: '', logoUrl: '', url: '' }];
	}

	function removeSponsor(i: number) {
		sponsorsInput = sponsorsInput.filter((_, idx) => idx !== i);
	}
	let feePanelOpen = $state(false);
	let feeSaving = $state(false);
	async function saveFee() {
		feeSaving = true;
		try {
			const updated = await api.put<any>(`/tournaments/${data.tournament.id}/fee`, { entry_fee: feeInput });
			data.tournament = { ...data.tournament, ...updated };
			feePanelOpen = false;
			success('报名费已保存');
		} catch (e: any) {
			error(e.message);
		} finally {
			feeSaving = false;
		}
	}

	// 赛事规则
	let rulesPanelOpen = $state(false);
	let rulesSaving = $state(false);
	let rulesInput = $state(untrack(() => data.tournament?.rules ?? ''));

	async function saveRules() {
		rulesSaving = true;
		try {
			const updated = await api.put<any>(`/tournaments/${data.tournament.id}/rules`, { rules: rulesInput });
			data.tournament = { ...data.tournament, ...updated };
			rulesPanelOpen = false;
			success('赛事规则已保存');
		} catch (e: any) {
			error(e.message || '保存失败');
		} finally {
			rulesSaving = false;
		}
	}

	// 报名表单自定义字段
	let customFields = $state<any[]>(untrack(() => (Array.isArray(data.tournament?.customFields) ? data.tournament.customFields : [])));
	let customPanelOpen = $state(false);
	let customSaving = $state(false);
	let newField = $state({ key: '', label: '', type: 'text', required: false, options: '' });
	const FIELD_TYPES: Record<string, string> = { text: '文本', number: '数字', select: '下拉选择', textarea: '多行文本' };

	function addField() {
		const label = newField.label.trim();
		if (!label) return error('请填写字段名称');
		const key = newField.key.trim() || label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32);
		if (!key) return error('字段标识无效');
		if (customFields.some((f) => f.key === key)) return error('字段标识已存在');
		customFields.push({
			key,
			label,
			type: newField.type,
			required: newField.required,
			options: newField.type === 'select' ? newField.options.split(/[,，]/).map((s: string) => s.trim()).filter(Boolean) : undefined,
		});
		newField = { key: '', label: '', type: 'text', required: false, options: '' };
	}

	async function saveCustomFields() {
		customSaving = true;
		try {
			const updated = await api.put<any>(`/tournaments/${data.tournament.id}/custom-fields`, { fields: customFields });
			customFields = Array.isArray(updated?.customFields) ? updated.customFields : [];
			data.tournament = { ...data.tournament, ...updated };
			customPanelOpen = false;
			success('报名表单已保存');
		} catch (e: any) {
			error(e.message || '保存失败');
		} finally {
			customSaving = false;
		}
	}

	const t = $derived(data.tournament);
	const teams = $derived(data.teams);

	// 数据统计
	let stats = $state<any>(null);
	$effect(() => {
		if (!stats) {
			api.get<any>(`/tournaments/${data.tournament.id}/stats`)
				.then((s) => { stats = s; })
				.catch(() => { stats = null; });
		}
	});

	// —— 导播与推广：OBS 直播挂件 + 招募海报 ——
	let shareOpen = $state(false);
	let overlayTheme = $state<'transparent' | 'dark' | 'light'>('transparent');
	let overlayMatchId = $state('');
	let overlayMatches = $state<any[]>([]);
	let overlayMatchesLoaded = $state(false);
	let siteOrigin = $state('');

	$effect(() => {
		if (typeof window !== 'undefined') siteOrigin = window.location.origin;
	});

	$effect(() => {
		if (data.tournament?.id && !overlayMatchesLoaded) {
			overlayMatchesLoaded = true;
			api.get<any[]>(`/tournaments/${data.tournament.id}/matches`)
				.then((res) => { overlayMatches = Array.isArray(res) ? res : []; })
				.catch(() => { overlayMatches = []; });
		}
	});

	let overlayShowSponsor = $state(true);

	const scoreboardOverlayUrl = $derived.by(() => {
		const params = new URLSearchParams();
		if (overlayTheme !== 'transparent') params.set('theme', overlayTheme);
		if (overlayMatchId) params.set('matchId', overlayMatchId);
		if (!overlayShowSponsor) params.set('sponsor', '0');
		const qs = params.toString();
		return `${siteOrigin}/overlay/tournaments/${data.tournament.id}/scoreboard${qs ? `?${qs}` : ''}`;
	});

	const bracketOverlayUrl = $derived.by(() => {
		const params = new URLSearchParams();
		if (overlayTheme !== 'transparent') params.set('theme', overlayTheme);
		const qs = params.toString();
		return `${siteOrigin}/overlay/tournaments/${data.tournament.id}/bracket${qs ? `?${qs}` : ''}`;
	});

	async function copyOverlayUrl(url: string, label: string) {
		try {
			await navigator.clipboard.writeText(url);
			success(`${label}链接已复制`);
		} catch {
			error('复制失败，请手动复制');
		}
	}

	const organizerSteps = $derived([
		{ num: 1, title: '分享招募', done: (teams?.length ?? 0) > 0, hint: '导出扫码海报发群' },
		{ num: 2, title: '审核与签到', done: (checkins?.stats?.checked ?? 0) > 0 || t.status !== 'draft', hint: '确认参赛队伍名单' },
		{ num: 3, title: '生成赛程', done: t.status !== 'draft' || overlayMatches.length > 0, hint: '一键生成对阵图' },
		{ num: 4, title: '录入赛果', done: t.status === 'completed' || (stats?.completedMatches ?? 0) > 0, hint: '支持 OBS 实时同步' },
	]);
</script>

<svelte:head>
	<title>{t.name} — 管理后台 — Tournix</title>
</svelte:head>

<div>
	<div class="mb-6">
		<BackLink href="/admin/tournaments">← 返回赛事列表</BackLink>
	</div>

	<!-- 4 步开赛进度引导条 -->
	<div class="grid grid-cols-2 lg:grid-cols-4 border-l border-t border-zinc-200 mb-6">
		{#each organizerSteps as step}
			<div class="border-r border-b border-zinc-200 px-4 py-3 {step.done ? 'bg-zinc-950 text-white' : 'bg-white text-zinc-950'}">
				<div class="flex items-center justify-between gap-2">
					<span class="text-[10px] font-bold uppercase tracking-widest {step.done ? 'text-accent' : 'text-zinc-400'}">STEP {step.num}</span>
					{#if step.done}
						<Check size={13} class="text-accent shrink-0" aria-hidden="true" />
					{:else}
						<Circle size={11} class="text-zinc-300 shrink-0" aria-hidden="true" />
					{/if}
				</div>
				<div class="font-bold text-sm mt-1">{step.title}</div>
				<div class="text-[11px] font-bold mt-0.5 {step.done ? 'text-white/60' : 'text-zinc-500'}">{step.hint}</div>
			</div>
		{/each}
	</div>

	<!-- 导播与推广：OBS 直播挂件 + 招募海报 -->
	<div class="rounded-xl shadow-xs border border-zinc-200 bg-white mb-6">
		<PanelHeader title="导播与推广" watermark="Broadcast">
			{#snippet right()}
				<span class="hidden md:block text-[10px] font-bold text-zinc-400 uppercase tracking-wider">OBS 透明挂件 · 扫码招募海报</span>
			{/snippet}
		</PanelHeader>
		<div class="p-4 space-y-4">
			<!-- Theme & Match Controls -->
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div class="flex items-center gap-1.5 flex-wrap">
					<span class="text-xs font-bold text-zinc-500 mr-1">挂件背景</span>
					{#each [
						{ value: 'transparent', label: '透明背景' },
						{ value: 'dark', label: '暗黑底' },
						{ value: 'light', label: '纯白底' },
					] as opt}
						<button
							type="button"
							onclick={() => (overlayTheme = opt.value as 'transparent' | 'dark' | 'light')}
							class="px-2.5 py-1 text-xs font-bold border transition-colors duration-150 {overlayTheme === opt.value ? 'bg-zinc-950 text-white border-zinc-200' : 'bg-white text-zinc-950 border-zinc-200 hover:border-zinc-200'}"
						>{opt.label}</button>
					{/each}
					<span class="w-px h-4 bg-zinc-950/20 mx-1" aria-hidden="true"></span>
					<span class="text-xs font-bold text-zinc-500 mr-1">赞助商条</span>
					<button
						type="button"
						onclick={() => (overlayShowSponsor = true)}
						class="px-2.5 py-1 text-xs font-bold border transition-colors duration-150 {overlayShowSponsor ? 'bg-zinc-950 text-white border-zinc-200' : 'bg-white text-zinc-950 border-zinc-200 hover:border-zinc-200'}"
					>显示</button>
					<button
						type="button"
						onclick={() => (overlayShowSponsor = false)}
						class="px-2.5 py-1 text-xs font-bold border transition-colors duration-150 {!overlayShowSponsor ? 'bg-zinc-950 text-white border-zinc-200' : 'bg-white text-zinc-950 border-zinc-200 hover:border-zinc-200'}"
					>隐藏</button>
				</div>
				<button
					type="button"
					onclick={() => (shareOpen = true)}
					class="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-accent text-white border border-accent hover:opacity-90 transition-opacity duration-150"
				>
					<Share2 size={14} class="shrink-0" aria-hidden="true" />
					生成招募海报 / 复制文案
				</button>
			</div>

			{#if overlayMatches.length > 0}
				<div class="flex items-center gap-2 flex-wrap">
					<span class="text-xs font-bold text-zinc-500 shrink-0">比分条对局</span>
					<button
						type="button"
						onclick={() => (overlayMatchId = '')}
						class="px-2.5 py-1 text-xs font-bold border transition-colors duration-150 {overlayMatchId === '' ? 'bg-zinc-950 text-white border-zinc-200' : 'bg-white text-zinc-950 border-zinc-200 hover:border-zinc-200'}"
					>自动追踪进行中</button>
					{#each overlayMatches.filter((m) => m.team1 && m.team2).slice(0, 6) as m}
						<button
							type="button"
							onclick={() => (overlayMatchId = m.id)}
							class="px-2.5 py-1 text-xs font-bold border transition-colors duration-150 {overlayMatchId === m.id ? 'bg-zinc-950 text-white border-zinc-200' : 'bg-white text-zinc-950 border-zinc-200 hover:border-zinc-200'}"
						>{m.team1.name} vs {m.team2.name}</button>
					{/each}
				</div>
			{/if}

			<div class="grid grid-cols-1 lg:grid-cols-2 gap-3">
				<div class="border border-zinc-200 p-3 bg-zinc-50">
					<div class="flex items-center justify-between gap-2 mb-2">
						<span class="inline-flex items-center gap-1.5 font-bold text-xs">
							<Radio size={13} class="text-accent shrink-0" aria-hidden="true" />
							OBS 实时比分条
						</span>
						<span class="text-[10px] font-bold text-zinc-500">推荐 1920×160</span>
					</div>
					<div class="text-[11px] font-mono text-zinc-700 bg-white border border-zinc-200 px-2.5 py-1.5 truncate mb-2.5">
						{scoreboardOverlayUrl}
					</div>
					<div class="flex gap-2">
						<button type="button" onclick={() => copyOverlayUrl(scoreboardOverlayUrl, '实时比分条')} class="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold bg-zinc-950 text-white hover:bg-accent transition-colors duration-150">
							<Copy size={12} aria-hidden="true" />复制链接
						</button>
						<a href={scoreboardOverlayUrl} target="_blank" rel="noopener noreferrer" class="rounded-lg inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold border border-zinc-200 bg-white text-zinc-950 hover:bg-zinc-100 transition-colors duration-150">
							<ExternalLink size={12} aria-hidden="true" />预览
						</a>
					</div>
				</div>

				<div class="border border-zinc-200 p-3 bg-zinc-50">
					<div class="flex items-center justify-between gap-2 mb-2">
						<span class="inline-flex items-center gap-1.5 font-bold text-xs">
							<Radio size={13} class="text-accent shrink-0" aria-hidden="true" />
							OBS 纯净赛程图
						</span>
						<span class="text-[10px] font-bold text-zinc-500">推荐 1920×1080</span>
					</div>
					<div class="text-[11px] font-mono text-zinc-700 bg-white border border-zinc-200 px-2.5 py-1.5 truncate mb-2.5">
						{bracketOverlayUrl}
					</div>
					<div class="flex gap-2">
						<button type="button" onclick={() => copyOverlayUrl(bracketOverlayUrl, '纯净赛程图')} class="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold bg-zinc-950 text-white hover:bg-accent transition-colors duration-150">
							<Copy size={12} aria-hidden="true" />复制链接
						</button>
						<a href={bracketOverlayUrl} target="_blank" rel="noopener noreferrer" class="rounded-lg inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold border border-zinc-200 bg-white text-zinc-950 hover:bg-zinc-100 transition-colors duration-150">
							<ExternalLink size={12} aria-hidden="true" />预览
						</a>
					</div>
				</div>
			</div>
		</div>
	</div>

	<SharePosterModal open={shareOpen} tournament={t} teamCount={teams?.length ?? 0} onclose={() => (shareOpen = false)} />

	<!-- Banner 预览 -->
	{#if t.coverImage ?? t.cover_image}
		<div class="relative border border-zinc-200 overflow-hidden mb-6 group">
			<img src={t.coverImage ?? t.cover_image} alt={t.name} class="w-full h-40 md:h-56 object-cover" />
			{#if t.status === 'draft'}
				<button onclick={() => { bannerOpen = true; settingsCard?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
					class="absolute top-2 right-2 bg-white border border-zinc-200 px-2 py-1 text-xs font-bold opacity-0 group-hover:opacity-100 transition-opacity duration-150">
					编辑 Banner
				</button>
			{/if}
		</div>
	{/if}

	<!-- 赛事设置 -->
	<div class="rounded-xl shadow-xs border border-zinc-200 bg-white mb-6" bind:this={settingsCard}>
		<PanelHeader title="赛事设置" watermark="Settings">
			{#snippet right()}
				<span class="hidden md:block text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Banner · 直播 · 报名费 · 赞助商 · 表单 · 规则</span>
			{/snippet}
		</PanelHeader>
		<div class="grid grid-cols-1 md:grid-cols-2 gap-px bg-zinc-950">
			<!-- 基本信息（draft 可编辑） -->
			<div class="bg-white {basicOpen ? 'md:col-span-2' : ''}">
				<button onclick={() => (t.status === 'draft' ? (basicOpen ? basicOpen = false : openBasic()) : null)}
					class="w-full flex items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-zinc-50 transition-colors duration-150 text-left">
					<div class="flex items-center gap-2.5 min-w-0">
						<PencilIcon size={15} class="shrink-0" aria-hidden="true" />
						<span class="font-bold text-sm tracking-tight shrink-0">基本信息</span>
						<span class="text-xs font-bold text-zinc-500 truncate">{t.name}</span>
					</div>
					{#if t.status === 'draft'}
						<span class="text-xs font-bold border border-zinc-200 px-2.5 py-1 bg-white hover:bg-zinc-100 transition-colors duration-150 shrink-0">
							{basicOpen ? '收起' : '编辑'}
						</span>
					{:else}
						<span class="text-[10px] font-bold uppercase tracking-wider text-zinc-400 shrink-0">赛事已开始，不可修改</span>
					{/if}
				</button>
				{#if basicOpen}
					<div class="px-4 pb-4 space-y-4">
						<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
							<div>
								<Label for="basicName">赛事名称 *</Label>
								<Input id="basicName" type="text" bind:value={basicName} />
							</div>
							<div>
								<Label for="basicGame">游戏</Label>
								<Input id="basicGame" type="text" bind:value={basicGame} />
							</div>
						</div>
						<div>
							<Label for="basicFormat">赛制</Label>
							<Select id="basicFormat" bind:value={basicFormat} options={basicFormats} />
						</div>
						<div class="grid grid-cols-3 gap-0 border-l border-t border-zinc-200">
							<div class="border-r border-b border-zinc-200 p-3">
								<Label for="basicMaxTeams">最大队伍数</Label>
								<Input id="basicMaxTeams" type="number" bind:value={basicMaxTeams} min="2" />
							</div>
							<div class="border-r border-b border-zinc-200 p-3">
								<Label for="basicTeamSize">每队人数</Label>
								<Input id="basicTeamSize" type="number" bind:value={basicTeamSize} min="1" />
							</div>
							<div class="border-r border-b border-zinc-200 p-3">
								<Label for="basicBoCount">BO 局数</Label>
								<Input id="basicBoCount" type="number" bind:value={basicBoCount} min="1" max="7" />
							</div>
						</div>
						<div class="flex items-center gap-2">
							<input type="checkbox" bind:checked={basicThirdPlace} id="basicThirdPlace"
								class="border border-zinc-200" />
							<label for="basicThirdPlace" class="text-sm font-bold">启用三四名决赛</label>
						</div>
						<div class="flex gap-2 pt-1">
							<Button onclick={saveBasic} disabled={basicSaving} en="Save" class="px-4">{basicSaving ? '保存中...' : '保存'}</Button>
							<button onclick={() => { openBasic(); basicOpen = false; }}
								class="rounded-xl shadow-xs border border-zinc-200 bg-white text-zinc-950 font-bold px-4 py-2 text-sm hover:bg-zinc-100 transition-colors duration-150">取消</button>
						</div>
					</div>
				{/if}
			</div>
			<!-- Banner -->
			<div class="bg-white {bannerOpen ? 'md:col-span-2' : ''}">
				<button onclick={() => (bannerOpen = !bannerOpen)}
					class="w-full flex items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-zinc-50 transition-colors duration-150 text-left">
					<div class="flex items-center gap-2.5 min-w-0">
						<ImageIcon size={15} class="shrink-0" aria-hidden="true" />
						<span class="font-bold text-sm tracking-tight shrink-0">Banner</span>
						{#if t.coverImage ?? t.cover_image}
							<span class="text-xs font-bold bg-zinc-950 text-white px-1.5 py-0.5 shrink-0">已设置</span>
						{:else}
							<span class="text-xs text-zinc-400 font-bold">未设置</span>
						{/if}
					</div>
					{#if t.status === 'draft'}
						<span class="text-xs font-bold border border-zinc-200 px-2.5 py-1 bg-white hover:bg-zinc-100 transition-colors duration-150 shrink-0">
							{bannerOpen ? '收起' : (t.coverImage ?? t.cover_image) ? '编辑' : '配置'}
						</span>
					{/if}
				</button>
				{#if bannerOpen && t.status === 'draft'}
					<div class="px-4 pb-4">
						<label for="bannerUrl" class="block text-sm font-bold text-zinc-950 mb-2">Banner 图片 URL</label>
						<div class="flex gap-0">
							<Input id="bannerUrl" type="url" bind:value={bannerUrl} placeholder="https://..." class="flex-1" />
							<Button onclick={saveBanner} en="Save" class="px-4">保存</Button>
							<button onclick={() => { bannerOpen = false; bannerUrl = t.coverImage ?? t.cover_image ?? ''; }}
								class="border border-l-0 border-zinc-200 bg-white text-zinc-950 font-bold px-4 py-2 text-sm hover:bg-zinc-100 transition-colors duration-150">取消</button>
						</div>
						{#if bannerUrl}
							<div class="mt-2 border border-zinc-200 overflow-hidden">
								<img src={bannerUrl} alt="preview" class="w-full h-32 object-cover" />
							</div>
						{/if}
					</div>
				{/if}
			</div>
			<!-- 直播 -->
			<div class="bg-white {livePanelOpen ? 'md:col-span-2' : ''}">
				<button onclick={() => (livePanelOpen = !livePanelOpen)}
					class="w-full flex items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-zinc-50 transition-colors duration-150 text-left">
					<div class="flex items-center gap-2.5 min-w-0">
						<VideoIcon size={15} class="shrink-0" aria-hidden="true" />
						<span class="font-bold text-sm tracking-tight shrink-0">直播嵌入</span>
						{#if liveUrlValue}
							<span class="text-xs text-zinc-400 font-bold truncate">{liveUrlValue}</span>
						{:else}
							<span class="text-xs text-zinc-400 font-bold">未配置</span>
						{/if}
					</div>
					<span class="text-xs font-bold border border-zinc-200 px-2.5 py-1 bg-white hover:bg-zinc-100 transition-colors duration-150 shrink-0">
						{livePanelOpen ? '收起' : liveUrlValue ? '编辑' : '+ 配置'}
					</span>
				</button>
				{#if livePanelOpen}
					<div class="px-4 pb-4">
						<Input type="url" bind:value={liveInput} placeholder="https://live.bilibili.com/... 或 YouTube/Twitch 链接" />
						<p class="text-xs text-zinc-500 mt-1 font-bold">支持 YouTube / Twitch 页内嵌入；B 站等受限平台将显示为外链按钮</p>
						<div class="mt-3 flex gap-2">
							<Button onclick={saveLive} en="Save" class="px-4">保存</Button>
							{#if liveUrlValue}
								<button onclick={clearLive} class="rounded-xl shadow-xs border border-zinc-200 bg-white text-accent font-bold px-3 py-2 text-sm hover:bg-zinc-100">移除直播</button>
							{/if}
						</div>
					</div>
				{/if}
			</div>
			<!-- 报名费 -->
			<div class="bg-white {feePanelOpen ? 'md:col-span-2' : ''}">
				<button onclick={() => (feePanelOpen = !feePanelOpen)}
					class="w-full flex items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-zinc-50 transition-colors duration-150 text-left">
					<div class="flex items-center gap-2.5 min-w-0">
						<TicketIcon size={15} class="shrink-0" aria-hidden="true" />
						<span class="font-bold text-sm tracking-tight shrink-0">报名费</span>
						{#if entryFeeValue > 0}
							<span class="text-xs font-bold bg-zinc-950 text-white px-1.5 py-0.5 shrink-0">¥{entryFeeValue}</span>
						{:else}
							<span class="text-xs text-zinc-400 font-bold">免费</span>
						{/if}
					</div>
					{#if t.status === 'draft'}
						<span class="text-xs font-bold border border-zinc-200 px-2.5 py-1 bg-white hover:bg-zinc-100 transition-colors duration-150 shrink-0">
							{feePanelOpen ? '收起' : entryFeeValue > 0 ? '修改' : '+ 设置'}
						</span>
					{:else}
						<span class="text-[10px] font-bold text-zinc-400 uppercase tracking-wider shrink-0">已锁定</span>
					{/if}
				</button>
				{#if feePanelOpen && t.status === 'draft'}
					<div class="px-4 pb-4">
						<Input type="number" bind:value={feeInput} min="0" />
						<p class="text-xs text-zinc-500 mt-1 font-bold">元为单位，0 = 免费。报名时自动生成支付订单，支付成功后才可审核通过；赛事开始后不可修改。</p>
						<div class="mt-3 flex gap-2">
							<Button onclick={saveFee} disabled={feeSaving} en="Save" class="px-4">{feeSaving ? '保存中...' : '保存'}</Button>
						</div>
					</div>
				{/if}
			</div>
			<!-- 赞助商与 Banner 广告位 -->
			<div class="bg-white {sponsorPanelOpen ? 'md:col-span-2' : ''}">
				<button onclick={() => (sponsorPanelOpen = !sponsorPanelOpen)}
					class="w-full flex items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-zinc-50 transition-colors duration-150 text-left">
					<div class="flex items-center gap-2.5 min-w-0">
						<HandshakeIcon size={15} class="shrink-0" aria-hidden="true" />
						<span class="font-bold text-sm tracking-tight shrink-0">赞助商与 Banner 广告位</span>
						{#if bannerUrlValue || sponsorCount > 0}
							<span class="text-xs font-bold bg-zinc-950 text-white px-1.5 py-0.5 shrink-0">{sponsorCount} 家赞助商</span>
						{:else}
							<span class="text-xs text-zinc-400 font-bold">未配置</span>
						{/if}
					</div>
					<span class="text-xs font-bold border border-zinc-200 px-2.5 py-1 bg-white hover:bg-zinc-100 transition-colors duration-150 shrink-0">
						{sponsorPanelOpen ? '收起' : bannerUrlValue || sponsorCount > 0 ? '编辑' : '+ 配置'}
					</span>
				</button>
				{#if sponsorPanelOpen}
					<div class="px-4 pb-4 space-y-4">
						<div>
							<label for="bannerInput" class="block text-sm font-bold text-zinc-950 mb-2">Banner 广告位图片 URL</label>
							<Input id="bannerInput" type="url" bind:value={bannerInput} placeholder="https://... 赛事页顶部展示的横幅图" />
							{#if bannerInput}
								{#if bannerPreviewError}
									<div class="mt-2 border border-dashed border-accent bg-accent/5 px-3 py-3 text-xs font-bold text-accent">
										横幅图片加载失败，请检查 URL 是否可公开访问（前台将自动隐藏避免出现裂图）。
									</div>
								{:else}
									<div class="mt-2 border border-zinc-200 overflow-hidden">
										<img src={bannerInput} alt="banner preview" onerror={() => (bannerPreviewError = true)} class="w-full h-28 object-cover" />
									</div>
								{/if}
							{/if}
						</div>
						<div>
							<div class="flex items-center justify-between mb-2">
								<span class="block text-sm font-bold text-zinc-950">赞助商 Logo 墙</span>
								<button onclick={addSponsor}
									class="text-xs font-bold border border-zinc-200 px-2.5 py-1 bg-white hover:bg-zinc-100 transition-colors duration-150">
									+ 添加赞助商
								</button>
							</div>
							{#if sponsorsInput.length === 0}
								<p class="text-xs text-zinc-400 font-bold py-2">暂无赞助商，点击右上角添加</p>
							{:else}
								<div class="space-y-2">
									{#each sponsorsInput as s, i}
										<div class="border border-zinc-200 p-2.5 flex flex-col md:flex-row md:items-center gap-2">
											<div class="w-10 h-10 shrink-0 border border-zinc-200 bg-zinc-50 flex items-center justify-center overflow-hidden" title={s.logoUrl && brokenSponsorPreviews[s.logoUrl] ? 'Logo 加载失败，前台将使用首字母徽章' : 'Logo 预览'}>
												{#if s.logoUrl.trim() && !brokenSponsorPreviews[s.logoUrl.trim()]}
													<img
														src={s.logoUrl.trim()}
														alt={s.name || 'logo'}
														class="w-full h-full object-contain p-1"
														onerror={() => { brokenSponsorPreviews = { ...brokenSponsorPreviews, [s.logoUrl.trim()]: true }; }}
													/>
												{:else}
													<span class="w-7 h-7 bg-zinc-950 text-white text-xs font-bold flex items-center justify-center uppercase">
														{(s.name.trim() || '?').slice(0, 1)}
													</span>
												{/if}
											</div>
											<Input type="text" bind:value={s.name} placeholder="赞助商名称" class="flex-1" />
											<Input type="url" bind:value={s.logoUrl} placeholder="Logo 图片 URL" class="flex-1" />
											<Input type="url" bind:value={s.url} placeholder="官网链接（可选）" class="flex-1" />
											<button onclick={() => removeSponsor(i)}
												class="rounded-xl shadow-xs border border-zinc-200 bg-white text-accent font-bold px-3 py-2 text-sm hover:bg-zinc-100 shrink-0">
												删除
											</button>
										</div>
									{/each}
								</div>
							{/if}
						</div>
						<div class="flex gap-2 pt-1">
							<Button onclick={saveSponsors} en="Save" class="px-4">保存</Button>
							{#if bannerUrlValue || sponsorCount > 0}
								<button onclick={clearSponsors} class="rounded-xl shadow-xs border border-zinc-200 bg-white text-accent font-bold px-3 py-2 text-sm hover:bg-zinc-100">清空</button>
							{/if}
						</div>
					</div>
				{/if}
			</div>
			<!-- 报名表单 -->
			<div class="bg-white {customPanelOpen ? 'md:col-span-2' : ''}">
				<button onclick={() => (customPanelOpen = !customPanelOpen)}
					class="w-full flex items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-zinc-50 transition-colors duration-150 text-left">
					<div class="flex items-center gap-2.5 min-w-0">
						<ClipboardListIcon size={15} class="shrink-0" aria-hidden="true" />
						<span class="font-bold text-sm tracking-tight shrink-0">报名表单</span>
						{#if customFields.length > 0}
							<span class="text-xs font-bold bg-zinc-950 text-white px-1.5 py-0.5 shrink-0">{customFields.length} 个字段</span>
						{:else}
							<span class="text-xs text-zinc-400 font-bold">默认表单</span>
						{/if}
					</div>
					{#if t.status === 'draft'}
						<span class="text-xs font-bold border border-zinc-200 px-2.5 py-1 bg-white hover:bg-zinc-100 transition-colors duration-150 shrink-0">
							{customPanelOpen ? '收起' : customFields.length > 0 ? '编辑' : '+ 配置'}
						</span>
					{:else}
						<span class="text-[10px] font-bold text-zinc-400 uppercase tracking-wider shrink-0">已锁定</span>
					{/if}
				</button>
				{#if customPanelOpen && t.status === 'draft'}
					<div class="px-4 pb-4 space-y-3">
						{#if customFields.length > 0}
							<div class="border border-zinc-200 divide-y divide-zinc-200">
								{#each customFields as f, i (f.key)}
									<div class="flex items-center justify-between gap-2 px-3 py-2">
										<div class="flex items-center gap-2 min-w-0 flex-wrap">
											<span class="font-bold text-sm truncate">{f.label}</span>
											{#if f.required}<span class="text-[10px] font-bold bg-accent text-white px-1">必填</span>{/if}
											<span class="text-[10px] font-bold text-zinc-400 border border-zinc-200 px-1">{FIELD_TYPES[f.type] ?? f.type}</span>
											{#if f.type === 'select' && f.options?.length}
												<span class="text-[11px] text-zinc-500 font-bold truncate">选项：{f.options.join(' / ')}</span>
											{/if}
										</div>
										<button onclick={() => customFields.splice(i, 1)} aria-label={`删除字段 ${f.label}`}
											class="text-accent text-xs font-bold border border-zinc-200 px-1.5 py-0.5 bg-white hover:bg-zinc-100 shrink-0">删除</button>
									</div>
								{/each}
							</div>
						{:else}
							<p class="text-sm text-zinc-500 font-bold">尚未配置自定义字段。可添加联系方式、游戏ID、段位等，报名时选手需填写。</p>
						{/if}
						<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 items-end">
							<div>
								<Label for="cfLabel">字段名称</Label>
								<Input id="cfLabel" bind:value={newField.label} placeholder="如：QQ号" />
							</div>
							<div>
								<Label for="cfType">类型</Label>
								<Select id="cfType" bind:value={newField.type} options={[{ value: 'text', label: '文本' }, { value: 'number', label: '数字' }, { value: 'select', label: '下拉选择' }, { value: 'textarea', label: '多行文本' }]} />
							</div>
							<div>
								<Label for="cfOptions">选项（逗号分隔）</Label>
								<Input id="cfOptions" bind:value={newField.options} placeholder="青铜/白银/黄金" disabled={newField.type !== 'select'} />
							</div>
							<div class="flex items-center gap-3 pb-1">
								<label class="flex items-center gap-1.5 text-sm font-bold cursor-pointer select-none">
									<input type="checkbox" bind:checked={newField.required} class="accent-black" /> 必填
								</label>
								<button onclick={addField}
									class="border border-zinc-200 bg-zinc-950 text-white px-3 py-2 text-sm font-bold hover:opacity-80 transition-opacity duration-150">+ 添加字段</button>
							</div>
						</div>
						<div class="flex gap-2 pt-1">
							<Button onclick={saveCustomFields} disabled={customSaving} en="Save" class="px-4">{customSaving ? '保存中...' : '保存表单'}</Button>
						</div>
					</div>
				{/if}
			</div>
			<!-- 赛事规则 -->
			<div class="bg-white {rulesPanelOpen ? 'md:col-span-2' : ''}">
				<button onclick={() => (rulesPanelOpen = !rulesPanelOpen)}
					class="w-full flex items-center justify-between gap-3 px-4 py-3 bg-white hover:bg-zinc-50 transition-colors duration-150 text-left">
					<div class="flex items-center gap-2.5 min-w-0">
						<ScrollTextIcon size={15} class="shrink-0" aria-hidden="true" />
						<span class="font-bold text-sm tracking-tight shrink-0">赛事规则</span>
						<span class="text-[10px] font-bold text-zinc-400 border border-zinc-200 px-1 shrink-0">Markdown</span>
						{#if t.rules}
							<span class="text-xs font-bold bg-zinc-950 text-white px-1.5 py-0.5 shrink-0">已添加</span>
						{:else}
							<span class="text-xs text-zinc-400 font-bold">未添加</span>
						{/if}
					</div>
					<span class="text-xs font-bold border border-zinc-200 px-2.5 py-1 bg-white hover:bg-zinc-100 transition-colors duration-150 shrink-0">
						{rulesPanelOpen ? '收起' : t.rules ? '编辑' : '+ 添加'}
					</span>
				</button>
				{#if rulesPanelOpen}
					<div class="px-4 pb-4 space-y-3">
						{#if !t.rules}
							<p class="text-sm text-zinc-400 font-bold">尚未添加规则，公开页不显示规则区块。</p>
						{/if}
						<textarea id="rulesInput" bind:value={rulesInput} rows="10"
							class="w-full rounded-lg border border-zinc-200 font-mono px-3 py-2 text-sm bg-white focus:outline-none focus:border-accent"
							placeholder="支持 Markdown：## 标题、- 列表、**加粗**、[链接](url)&#10;&#10;## 赛制&#10;- 单败淘汰 BO3，每队 5 人&#10;&#10;## 奖品&#10;- 冠军：¥500 + 奖杯&#10;&#10;## 联系方式&#10;- QQ 群：123456&#10;- 邮箱：contact@example.com"></textarea>
						<div class="flex items-center gap-3">
							<Button onclick={saveRules} disabled={rulesSaving} en="Save" class="px-4">{rulesSaving ? '保存中...' : '保存规则'}</Button>
							<span class="text-xs text-zinc-400 font-bold">保存后公开页立即展示</span>
						</div>
					</div>
				{/if}
			</div>
		</div>
	</div>

		<div class="rounded-xl shadow-xs border border-zinc-200 bg-white mb-6">
			<PanelHeader title="数据统计与导出" watermark="Stats" />
			<div class="p-4">
				{#if stats}
					<div class="grid grid-cols-2 md:grid-cols-4 gap-0 border-l border-t border-zinc-200 mb-4">
						<div class="border-r border-b border-zinc-200 p-3">
							<div class="text-xs text-zinc-500 font-bold">报名</div>
							<div class="text-xl font-bold">{stats.registrations.total}</div>
							<div class="text-[11px] text-zinc-400 font-bold">通过 {stats.registrations.approved} · 待审 {stats.registrations.pending} · 拒绝 {stats.registrations.rejected}</div>
						</div>
						<div class="border-r border-b border-zinc-200 p-3">
							<div class="text-xs text-zinc-500 font-bold">签到</div>
							<div class="text-xl font-bold">{stats.teams.checkedIn}<span class="text-sm text-zinc-400 font-bold">/{stats.teams.total}</span></div>
							<div class="text-[11px] text-zinc-400 font-bold">已到 / 参赛队伍</div>
						</div>
						<div class="border-r border-b border-zinc-200 p-3">
							<div class="text-xs text-zinc-500 font-bold">比赛</div>
							<div class="text-xl font-bold">{stats.matches.completed}<span class="text-sm text-zinc-400 font-bold">/{stats.matches.total}</span></div>
							<div class="text-[11px] text-zinc-400 font-bold">已结束 / 全部</div>
						</div>
						<div class="border-r border-b border-zinc-200 p-3">
							<div class="text-xs text-zinc-500 font-bold">收款</div>
							<div class="text-xl font-bold">¥{stats.payments.amount}</div>
							<div class="text-[11px] text-zinc-400 font-bold">{stats.payments.paid} 笔已支付</div>
						</div>
					</div>
					<div class="flex flex-wrap gap-2">
						<a href={`/api/v1/tournaments/${data.tournament.id}/export/registrations.csv`}
							class="border border-zinc-200 bg-zinc-950 text-white font-bold px-3 py-2 text-sm hover:bg-zinc-800 transition-colors duration-150">导出报名名单</a>
						<a href={`/api/v1/tournaments/${data.tournament.id}/export/bracket.csv`}
							class="border border-zinc-200 bg-zinc-950 text-white font-bold px-3 py-2 text-sm hover:bg-zinc-800 transition-colors duration-150">导出赛程</a>
						<a href={`/api/v1/tournaments/${data.tournament.id}/export/standings.csv`}
							class="border border-zinc-200 bg-zinc-950 text-white font-bold px-3 py-2 text-sm hover:bg-zinc-800 transition-colors duration-150">导出积分榜</a>
					</div>
				{:else}
					<div class="text-xs text-zinc-400 font-bold">统计加载中...</div>
				{/if}
			</div>
		</div>

	<div class="flex items-start justify-between mb-6">
		<div>
			<h1 class="font-bold text-2xl md:text-4xl tracking-tight text-zinc-950">{t.name}</h1>
			<p class="text-sm text-zinc-600 mt-1">{t.game} · {FORMAT_MAP[t.format] ?? t.format} · {TOURNAMENT_STATUS_MAP[t.status]?.label ?? t.status}</p>
		</div>
		<div class="flex gap-2">
			{#if t.status === 'draft'}
				{#if teams.length >= 2}
					<button
						onclick={openSeedPanel}
						class="rounded-xl shadow-xs border border-zinc-200 bg-white text-zinc-950 font-bold px-4 py-2 text-sm transition-colors duration-150 active:opacity-70 press"
					>
						种子排位
					</button>
				{/if}
				<Button onclick={generateBracket} disabled={generating} en="Generate Bracket">
					<ArrowRight size={14} class="shrink-0" aria-hidden="true" />
					{generating ? '生成中...' : '生成赛程'}
				</Button>
			{:else}
				<button onclick={resetBracket} disabled={generating}
					class="rounded-xl shadow-xs border border-zinc-200 bg-white text-zinc-950 font-bold px-4 py-2 text-sm transition-opacity duration-150 active:opacity-70 disabled:opacity-50">
					{generating ? '重置中...' : '重置赛程'}
				</button>
			{/if}
		</div>
	</div>

	{#if seedPanelOpen}
		<SeedRankingPanel teams={teams} tournamentId={data.tournament.id} onclose={() => (seedPanelOpen = false)} />
	{/if}

	<div class="grid grid-cols-2 md:grid-cols-4 gap-0 border-l border-t border-zinc-200 mb-6">
		<div class="border-r border-b border-zinc-200 bg-white p-4">
			<div class="text-xs text-zinc-500 font-bold">赛制</div>
			<div class="font-bold text-lg mt-1">{FORMAT_MAP[t.format] ?? t.format}</div>
		</div>
		<div class="border-r border-b border-zinc-200 bg-white p-4">
			<div class="text-xs text-zinc-500 font-bold">队伍</div>
			<div class="font-bold text-lg mt-1">{teams.length}/{t.maxTeams}</div>
		</div>
		<div class="border-r border-b border-zinc-200 bg-white p-4">
			<div class="text-xs text-zinc-500 font-bold">局数</div>
			<div class="font-bold text-lg mt-1">BO{t.boCount}</div>
		</div>
		<div class="border-r border-b border-zinc-200 bg-white p-4">
			<div class="text-xs text-zinc-500 font-bold">状态</div>
			<div class="font-bold text-lg mt-1">{TOURNAMENT_STATUS_MAP[t.status]?.label ?? t.status}</div>
		</div>
	</div>

	<div class="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
		{#if t.status === 'draft'}
		<div class="rounded-xl shadow-xs border border-zinc-200 bg-white">
			<PanelHeader title="报名审核" watermark="Review" badge={pendingRegs.length} />
			<div class="p-4">
				{#if registrations.length === 0}
					<p class="text-sm text-zinc-500 font-bold text-center py-2">暂无报名</p>
				{:else}
					<div class="space-y-2">
						{#each registrations as reg (reg.id)}
							<div class="rounded-xl shadow-xs border border-zinc-200 bg-white grid grid-cols-1 sm:grid-cols-[1fr_auto]">
								<div class="px-3 py-2.5 border-b sm:border-b-0 sm:border-r border-zinc-200 min-w-0">
									<div class="flex items-center gap-2 flex-wrap">
										<StatusBadge status={reg.status} map={REGISTRATION_STATUS_MAP} />
										{#if reg.payment}
											{#if reg.payment.status === 'paid'}
												<span class="text-xs font-bold bg-zinc-950 text-white px-1.5 py-0.5">已支付 ¥{reg.payment.amount}</span>
											{:else}
												<span class="text-xs font-bold bg-zinc-100 border border-zinc-200 px-1.5 py-0.5">待支付 ¥{reg.payment.amount}</span>
											{/if}
										{/if}
										<span class="text-sm font-bold truncate">{reg.teamName}</span>
									</div>
									<div class="mt-1 flex items-center gap-3 text-xs text-zinc-500 font-bold flex-wrap">
										<span>报名人：{reg.applicant?.username ?? '—'}</span>
										<span class="text-zinc-400">{reg.players?.length ?? 0} 名选手</span>
										{#if reg.status === 'rejected' && reg.note}
											<span>原因：{reg.note}</span>
										{/if}
									</div>
									{#if reg.answers && Object.keys(reg.answers).length > 0}
										<div class="mt-1 flex items-center gap-2 text-[11px] text-zinc-500 font-bold flex-wrap">
											{#each Object.entries(reg.answers) as [k, v]}
												<span class="border border-zinc-200 px-1 py-0.5 bg-zinc-50">{(customFields.find((f) => f.key === k)?.label ?? k)}：{v}</span>
											{/each}
										</div>
									{/if}
								</div>
								<div class="flex items-center justify-end gap-1 px-3 py-2.5">
									{#if reg.status === 'pending'}
										<button onclick={() => approveRegistration(reg.id)} disabled={reviewing === reg.id}
											class="rounded-lg font-sans font-bold border border-zinc-200 bg-zinc-950 text-white px-3 py-1 text-xs transition-opacity duration-150 active:opacity-70 disabled:opacity-50">通过</button>
										<button onclick={() => rejectRegistration(reg.id)} disabled={reviewing === reg.id}
											class="rounded-lg font-sans font-bold border border-zinc-200 bg-white text-accent px-3 py-1 text-xs transition-opacity duration-150 active:opacity-70 disabled:opacity-50">拒绝</button>
									{/if}
								</div>
							</div>
						{/each}
					</div>
				{/if}
			</div>
		</div>
		{/if}

		<div class="rounded-xl shadow-xs border border-zinc-200 bg-white {t.status === 'draft' ? '' : 'lg:col-span-2'}">
		<PanelHeader title="签到管理" watermark="Check-in" meta={checkinMeta}>
			{#snippet right()}
				<button
					onclick={showQr}
					class="text-xs font-bold text-white/80 border-b border-white/50 hover:text-white hover:border-white transition-colors duration-150 inline-flex items-center gap-1"
					title="展示赛事签到二维码"
				>
					<QrCode size={13} class="shrink-0" aria-hidden="true" />
					签到二维码
				</button>
			{/snippet}
		</PanelHeader>
		<div class="p-4">
			{#if checkins.teams.length === 0}
				<p class="text-sm text-zinc-500 font-bold text-center py-2">暂无队伍</p>
			{:else}
				<div class="flex items-center gap-3 mb-3 text-xs font-bold text-zinc-500">
					<span class="inline-block w-2 h-2 bg-accent" aria-hidden="true"></span> 已到 {checkins.stats.checked}
					<span class="inline-block w-2 h-2 bg-zinc-300" aria-hidden="true"></span> 未到 {checkins.stats.total - checkins.stats.checked}
				</div>
				<div class="space-y-1">
					{#each checkins.teams as t (t.teamId)}
						<div class="rounded-xl shadow-xs grid grid-cols-1 sm:grid-cols-[1fr_auto] border border-zinc-200 bg-white">
							<div class="flex items-center gap-3 px-3 py-2.5 border-b sm:border-b-0 sm:border-r border-zinc-200 min-w-0">
								<span class="text-xs font-bold tabular-nums text-zinc-500 shrink-0">{String(t.seed ?? '').padStart(2, '0')}</span>
								<span class="text-sm shrink-0 {t.checkedIn ? 'text-accent' : 'text-zinc-300'}" aria-hidden="true">
									{#if t.checkedIn}<Check size={14} class="shrink-0" />{:else}<Circle size={14} class="shrink-0" />{/if}
								</span>
								<span class="text-sm font-bold truncate">{t.name}</span>
								{#if t.checkedInAt}
									<span class="text-xs text-zinc-400 font-bold shrink-0">{new Date(t.checkedInAt).toLocaleTimeString()}</span>
								{/if}
							</div>
							<div class="flex items-center justify-end px-3 py-2.5">
								<button
									onclick={() => toggleCheckin(t.teamId)}
									disabled={checkinToggling === t.teamId}
									class="rounded-lg font-sans font-bold border border-zinc-200 px-3 py-1 text-xs transition-colors duration-150 active:opacity-70 disabled:opacity-50 {t.checkedIn
										? 'bg-white text-accent hover:bg-zinc-100'
										: 'bg-zinc-950 text-white hover:bg-zinc-800'}"
								>
									{t.checkedIn ? '取消签到' : '标记到场'}
								</button>
							</div>
						</div>
					{/each}
				</div>
				{#if qrOpen}
					<div class="rounded-xl shadow-xs border border-zinc-200 bg-white p-4 text-center mt-2">
						{#if qrUrl}
							<img src={qrUrl} alt="签到二维码" class="w-44 h-44 mx-auto border border-zinc-200" />
							<p class="text-sm font-bold text-zinc-950 mt-3">赛事签到二维码</p>
							<p class="text-xs text-zinc-400 font-bold mt-1">所有队伍扫码后登录，按身份匹配队伍签到</p>
							<button
								onclick={() => { qrOpen = false; qrUrl = ''; }}
								class="mt-3 rounded-lg font-sans font-bold border border-zinc-200 px-4 py-1.5 text-xs bg-zinc-950 text-white hover:bg-zinc-800 transition-colors duration-150"
							>关闭</button>
						{/if}
					</div>
				{/if}
			{/if}
		</div>
	</div>
	</div>

	<div class="grid grid-cols-3 gap-0 border-l border-t border-zinc-200">
		<a href="/admin/tournaments/{t.id}/teams"
			class="border-r border-b border-zinc-200 bg-white p-4 md:p-6 hover:bg-zinc-50 transition-colors duration-150 text-center">
			<div class="font-bold text-sm md:text-base">队伍管理</div>
			<div class="text-xs text-zinc-500 mt-1 font-bold">{teams.length} 支队伍</div>
			<div class="text-xs font-bold text-zinc-950 mt-2">→</div>
		</a>
		<a href="/admin/tournaments/{t.id}/matches"
			class="border-r border-b border-zinc-200 bg-white p-4 md:p-6 hover:bg-zinc-50 transition-colors duration-150 text-center">
			<div class="font-bold text-sm md:text-base">比赛管理</div>
			<div class="text-xs text-zinc-500 mt-1 font-bold">录入比分</div>
			<div class="text-xs font-bold text-zinc-950 mt-2">→</div>
		</a>
		<a href="/tournaments/{t.id}/bracket"
			class="border-r border-b border-zinc-200 bg-white p-4 md:p-6 hover:bg-zinc-50 transition-colors duration-150 text-center">
			<div class="font-bold text-sm md:text-base">赛程图</div>
			<div class="text-xs text-zinc-500 mt-1 font-bold">全屏查看</div>
			<div class="text-xs font-bold text-zinc-950 mt-2">→</div>
		</a>
	</div>
</div>
