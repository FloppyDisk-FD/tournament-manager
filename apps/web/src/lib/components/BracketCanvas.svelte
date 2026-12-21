<script lang="ts">
	import { onMount, tick } from 'svelte';
	import {
		ArrowRight,
		Maximize2,
		RefreshCw,
		Search,
		Star,
		Trophy,
		X,
		ExternalLink,
		GitFork,
		ZoomIn,
		ZoomOut,
	} from 'lucide-svelte';
	import { api } from '$lib/api/client';
	import EmptyState from '$lib/components/EmptyState.svelte';

	let {
		tournament,
		stages = [],
		embedded = false,
		onRefresh,
		refreshing = false,
		autoRefresh = false,
		onToggleAutoRefresh,
	}: {
		tournament: any;
		stages?: any[];
		embedded?: boolean;
		onRefresh?: () => Promise<void> | void;
		refreshing?: boolean;
		autoRefresh?: boolean;
		onToggleAutoRefresh?: () => void;
	} = $props();

	// 几何常量
	const CARD_H = 88;
	const GAP = 28;
	const COL_W = 240;
	const COL_W_FINAL = 256;
	const COL_GAP = 56;
	const CHAMP_W = 220;
	const HEADER_H = 44; // h-8 (32) + mb-3 (12)

	// 视图与缩放状态
	let viewportEl: HTMLElement | undefined = $state();
	let contentEl: HTMLElement | undefined = $state();
	let contentW = $state(0);
	let contentH = $state(0);
	let viewportW = $state(0);
	let scale = $state(1);
	let didInitialFit = false;
	const SCALE_MIN = 0.45;
	const SCALE_MAX = 1.8;

	// 阶段筛选：-1 表示全部阶段
	let selectedStageIdx = $state(-1);

	// 队标破损兜底
	let brokenLogos = $state<Record<string, boolean>>({});
	function markLogoBroken(url: string) {
		if (!brokenLogos[url]) {
			brokenLogos = { ...brokenLogos, [url]: true };
		}
	}

	// 队伍路径高亮与搜索
	let hoveredTeamId = $state<string | null>(null);
	let pinnedTeamId = $state<string | null>(null);
	let searchOpen = $state(false);
	let searchQuery = $state('');
	let searchWrapEl: HTMLElement | undefined = $state();
	const activeTeamId = $derived(pinnedTeamId ?? hoveredTeamId);

	// 悬浮战队卡详情（懒加载 + 缓存 + 160ms 防抖）
	const teamCache = new Map<string, any>();
	let hoveredTeam = $state<{
		id: string;
		name: string;
		logoEmoji?: string | null;
		logoUrl?: string | null;
		players?: any[];
		dir: 'up' | 'down';
	} | null>(null);
	let hoverAnchorKey = $state<string | null>(null);
	let hoverLoadingId = $state<string | null>(null);
	let showTimer: ReturnType<typeof setTimeout> | undefined;
	let hideTimer: ReturnType<typeof setTimeout> | undefined;

	// 拖拽平移状态
	let isDragging = $state(false);
	let dragPointerId: number | null = null;
	let dragStartX = 0;
	let dragStartY = 0;
	let dragScrollLeft = 0;
	let dragScrollTop = 0;
	let suppressClick = false;

	// —— 工具函数 ——
	function normalizedStage(s: any) {
		if (!s) return s;
		return {
			...s,
			type: s.type ?? s.stageType ?? s.stage_type,
			name: s.name ?? s.stageName ?? s.stage_name,
		};
	}

	function logoUrlOf(t: any): string | null {
		return t?.logoUrl ?? t?.logo_url ?? null;
	}

	function logoEmojiOf(t: any): string | null {
		return t?.logoEmoji ?? t?.logo_emoji ?? null;
	}

	function sortRound(matches: any[]): any[] {
		return [...matches].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
	}

	function getWinner(m: any): any | null {
		if (!m) return null;
		const status = m.status;
		if (status !== 'completed' && status !== 'walkthrough') return null;

		const wid = m.winner_id ?? m.winnerId;
		if (wid) {
			if (m.team1?.id === wid) return m.team1;
			if (m.team2?.id === wid) return m.team2;
		}
		const s1 = m.team1_score ?? 0;
		const s2 = m.team2_score ?? 0;
		if (s1 > s2 && m.team1) return m.team1;
		if (s2 > s1 && m.team2) return m.team2;
		if (status === 'walkthrough') {
			if (m.team1 && !m.team2) return m.team1;
			if (!m.team1 && m.team2) return m.team2;
		}
		return null;
	}

	function gamesSummary(m: any): string {
		const games = m?.games;
		if (!games || games.length === 0) return '';
		let t1 = 0;
		let t2 = 0;
		for (const g of games) {
			if (g.winner_id == null) continue;
			if (m.team1 && g.winner_id === m.team1.id) t1++;
			else if (m.team2 && g.winner_id === m.team2.id) t2++;
		}
		if (t1 === 0 && t2 === 0) return `BO${games.length}`;
		return `BO${games.length} · ${t1}-${t2}`;
	}

	function formatShortTime(val: string | null | undefined): string {
		if (!val) return '';
		const d = new Date(val);
		if (Number.isNaN(d.getTime())) return '';
		const mm = String(d.getMonth() + 1).padStart(2, '0');
		const dd = String(d.getDate()).padStart(2, '0');
		const hh = String(d.getHours()).padStart(2, '0');
		const mi = String(d.getMinutes()).padStart(2, '0');
		return `${mm}/${dd} ${hh}:${mi}`;
	}

	function roundLabel(
		roundNum: number,
		totalRounds: number,
		stageType?: string,
		tournamentFormat?: string
	): string {
		if (stageType === 'grand_final') return '总决赛';
		if (stageType === 'losers_bracket') {
			if (roundNum >= totalRounds) return '败者组决赛';
			if (totalRounds >= 2 && roundNum === totalRounds - 1) return '败者组半决赛';
			return `败者组 R${roundNum}`;
		}
		if (stageType === 'winners_bracket' && tournamentFormat !== 'single_elim') {
			if (roundNum >= totalRounds) return '胜者组决赛';
			if (totalRounds - roundNum === 1) return '胜者组半决赛';
			if (totalRounds - roundNum === 2) return '胜者组 1/4 决赛';
			return `胜者组 R${roundNum}`;
		}
		if (roundNum >= totalRounds) return '决赛';
		if (totalRounds - roundNum === 1) return '半决赛';
		if (totalRounds - roundNum === 2) return '1/4 决赛';
		if (totalRounds - roundNum === 3) return '1/8 决赛';
		if (totalRounds - roundNum === 4) return '1/16 决赛';
		return `第 ${roundNum} 轮`;
	}

	function getRoundRobinTeams(stage: any): any[] {
		const map = new Map<string, any>();
		for (const r of stage.rounds ?? []) {
			for (const m of r.matches ?? []) {
				if (m.team1 && !map.has(m.team1.id)) map.set(m.team1.id, m.team1);
				if (m.team2 && !map.has(m.team2.id)) map.set(m.team2.id, m.team2);
			}
		}
		const arr = [...map.values()];
		arr.sort(
			(a, b) => (a.seed ?? 9999) - (b.seed ?? 9999) || String(a.name).localeCompare(String(b.name))
		);
		return arr;
	}

	function findMatchBetween(stage: any, aId: string, bId: string): any | null {
		for (const r of stage.rounds ?? []) {
			for (const m of r.matches ?? []) {
				const t1 = m.team1?.id;
				const t2 = m.team2?.id;
				if ((t1 === aId && t2 === bId) || (t1 === bId && t2 === aId)) return m;
			}
		}
		return null;
	}

	function cellScore(m: any, rowTeamId: string): string {
		if (!m) return '';
		if (m.team1 && m.team1.id === rowTeamId)
			return `${m.team1_score ?? 0}:${m.team2_score ?? 0}`;
		if (m.team2 && m.team2.id === rowTeamId)
			return `${m.team2_score ?? 0}:${m.team1_score ?? 0}`;
		return '';
	}

	function buildStandings(stage: any, teams: any[]): any[] {
		const rows = teams.map((t) => ({ team: t, w: 0, d: 0, l: 0, pts: 0, gd: 0, played: 0 }));
		const byId = new Map(rows.map((r) => [r.team.id, r]));
		const h2h = new Map<string, Map<string, number>>();
		for (const r of stage.rounds ?? []) {
			for (const m of r.matches ?? []) {
				if (m.status !== 'completed' && m.status !== 'walkthrough') continue;
				if (!m.team1 || !m.team2) continue;
				const s1 = m.team1_score ?? 0;
				const s2 = m.team2_score ?? 0;
				const a = byId.get(m.team1.id);
				const b = byId.get(m.team2.id);
				if (!a || !b) continue;
				a.played++;
				b.played++;
				const winner = getWinner(m);
				const winnerId = winner?.id ?? null;
				if (!winnerId) {
					a.d++;
					b.d++;
					a.pts++;
					b.pts++;
				} else {
					const win = winnerId === m.team1.id ? a : b;
					const lose = winnerId === m.team1.id ? b : a;
					win.w++;
					lose.l++;
					win.pts += 3;
					if (!h2h.has(win.team.id)) h2h.set(win.team.id, new Map());
					if (!h2h.has(lose.team.id)) h2h.set(lose.team.id, new Map());
					h2h.get(win.team.id)!.set(lose.team.id, (h2h.get(win.team.id)!.get(lose.team.id) ?? 0) + 1);
					h2h.get(lose.team.id)!.set(win.team.id, (h2h.get(lose.team.id)!.get(win.team.id) ?? 0) - 1);
				}
				a.gd += s1 - s2;
				b.gd += s2 - s1;
			}
		}
		rows.sort((x, y) => {
			if (y.pts !== x.pts) return y.pts - x.pts;
			const wd = y.w - y.l - (x.w - x.l);
			if (wd !== 0) return wd;
			if (y.gd !== x.gd) return y.gd - x.gd;
			return -((h2h.get(x.team.id)?.get(y.team.id) ?? 0) || 0);
		});
		return rows;
	}

	// —— 规范化阶段与双败布局判断 ——
	const normStages = $derived(stages.map(normalizedStage));
	const allTeams = $derived.by(() => {
		const map = new Map<string, any>();
		for (const s of normStages) {
			for (const r of s.rounds ?? []) {
				for (const m of r.matches ?? []) {
					if (m.team1?.id && !map.has(m.team1.id)) map.set(m.team1.id, m.team1);
					if (m.team2?.id && !map.has(m.team2.id)) map.set(m.team2.id, m.team2);
				}
			}
		}
		return [...map.values()].sort(
			(a, b) => (a.seed ?? 9999) - (b.seed ?? 9999) || String(a.name).localeCompare(String(b.name))
		);
	});
	const filteredTeams = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		if (!q) return allTeams;
		return allTeams.filter(
			(t) =>
				String(t.name ?? '')
					.toLowerCase()
					.includes(q) || (t.seed != null && `#${t.seed}`.includes(q))
		);
	});
	const pinnedTeam = $derived(allTeams.find((t) => t.id === pinnedTeamId) ?? null);

	const visibleStages = $derived(
		selectedStageIdx === -1
			? normStages
			: normStages[selectedStageIdx]
				? [normStages[selectedStageIdx]]
				: normStages
	);
	const useDoubleElimLayout = $derived(
		selectedStageIdx === -1 &&
			normStages.some((s) => s.type === 'winners_bracket') &&
			normStages.some((s) => s.type === 'losers_bracket')
	);
	const deWinners = $derived(normStages.find((s) => s.type === 'winners_bracket') ?? null);
	const deLosers = $derived(normStages.find((s) => s.type === 'losers_bracket') ?? null);
	const deGrandFinal = $derived(normStages.find((s) => s.type === 'grand_final') ?? null);
	const deOthers = $derived(
		normStages.filter(
			(s) => s.type !== 'winners_bracket' && s.type !== 'losers_bracket' && s.type !== 'grand_final'
		)
	);

	// —— 淘汰赛阶段几何与连线计算 ——
	type BracketEdge = {
		d: string;
		x1: number;
		y1: number;
		x2: number;
		y2: number;
		kind: 'undecided' | 'decided' | 'potential' | 'highlighted';
		key: string;
	};

	function computeElimLayout(stage: any) {
		const rawRounds = (stage?.rounds ?? []).filter((r: any) => (r.matches ?? []).length > 0);
		if (rawRounds.length === 0) {
			return {
				mainRounds: [] as { round: number; matches: any[]; label: string; isLast: boolean; colX: number; colW: number; pitch: number }[],
				thirdPlaceMatch: null as any | null,
				thirdTop: 0,
				H: CARD_H + GAP,
				treeWidth: COL_W,
				champion: null as any | null,
				isChampionship: false,
				finalCenterY: (CARD_H + GAP) / 2,
				finalColRight: COL_W,
				edges: [] as BracketEdge[],
				totalHeight: HEADER_H + CARD_H + GAP,
			};
		}

		// 分离季军赛：最后一轮若有 2 场且第 2 场为季军赛 (position === 1 && bracket_pos == null)
		let thirdPlaceMatch: any | null = null;
		const mainRoundsRaw = rawRounds.map((r: any, ri: number) => {
			const sorted = sortRound(r.matches ?? []);
			const isLast = ri === rawRounds.length - 1;
			if (isLast && sorted.length === 2) {
				const second = sorted[1];
				if ((second.position ?? 1) === 1 && (second.bracket_pos ?? second.bracketPos) == null) {
					thirdPlaceMatch = second;
					return { ...r, matches: [sorted[0]] };
				}
			}
			return { ...r, matches: sorted };
		});

		const maxMatches = Math.max(1, ...mainRoundsRaw.map((r: any) => r.matches.length));
		const H = maxMatches * (CARD_H + GAP);

		const isChampionship =
			stage.type === 'grand_final' ||
			(tournament?.format === 'single_elim' && stage.type === 'winners_bracket');

		let cursorX = 0;
		const mainRounds = mainRoundsRaw.map((r: any, ri: number) => {
			const isLast = ri === mainRoundsRaw.length - 1;
			const colW = isLast ? COL_W_FINAL : COL_W;
			const colX = cursorX;
			cursorX += colW + (isLast ? 0 : COL_GAP);
			const n = Math.max(r.matches.length, 1);
			const pitch = H / n;
			return {
				round: r.round,
				matches: r.matches as any[],
				label: roundLabel(r.round, mainRoundsRaw.length, stage.type, tournament?.format),
				isLast,
				colX,
				colW,
				pitch,
			};
		});

		const finalRound = mainRounds[mainRounds.length - 1];
		const finalMatch = finalRound?.matches[0] ?? null;
		const champion = isChampionship && finalMatch ? getWinner(finalMatch) : null;
		const finalColRight = finalRound ? finalRound.colX + finalRound.colW : COL_W;
		const finalCenterY = finalRound ? 0.5 * finalRound.pitch : H / 2;
		const treeWidth = champion ? finalColRight + COL_GAP + CHAMP_W : finalColRight;

		// 坐标映射（用于 SVG 连线）
		const coords = new Map<
			string,
			{ xLeft: number; xRight: number; y: number; ri: number; mi: number; match: any }
		>();
		for (let ri = 0; ri < mainRounds.length; ri++) {
			const r = mainRounds[ri];
			for (let mi = 0; mi < r.matches.length; mi++) {
				const m = r.matches[mi];
				const y = (mi + 0.5) * r.pitch;
				coords.set(m.id, {
					xLeft: r.colX,
					xRight: r.colX + r.colW,
					y,
					ri,
					mi,
					match: m,
				});
			}
		}

		// 构建连线
		const edges: BracketEdge[] = [];
		const edgeKindFor = (
			src: any,
			dst: any | null
		): 'undecided' | 'decided' | 'potential' | 'highlighted' => {
			const w = getWinner(src);
			if (activeTeamId) {
				if (w && w.id === activeTeamId) return 'highlighted';
				if (
					dst &&
					(src.team1?.id === activeTeamId || src.team2?.id === activeTeamId) &&
					(dst.team1?.id === activeTeamId || dst.team2?.id === activeTeamId)
				) {
					return 'highlighted';
				}
				if (
					!w &&
					(src.team1?.id === activeTeamId || src.team2?.id === activeTeamId)
				) {
					return 'potential';
				}
			}
			return w ? 'decided' : 'undecided';
		};

		for (let ri = 0; ri < mainRounds.length; ri++) {
			const r = mainRounds[ri];
			const nextR = mainRounds[ri + 1];
			const n = r.matches.length;
			for (let mi = 0; mi < n; mi++) {
				const m = r.matches[mi];
				const srcCoord = coords.get(m.id);
				if (!srcCoord) continue;

				const nextId = m.next_match_id ?? m.nextMatchId;
				let dstCoord = nextId ? coords.get(nextId) : undefined;

				// 位置回退规则（当接口未返回 next_match_id 时）
				if (!dstCoord && nextR && !nextId) {
					if (nextR.matches.length * 2 === n) {
						const target = nextR.matches[Math.floor(mi / 2)];
						if (target) dstCoord = coords.get(target.id);
					} else if (nextR.matches.length === n) {
						const target = nextR.matches[mi];
						if (target) dstCoord = coords.get(target.id);
					}
				}

				if (dstCoord && dstCoord.ri > ri) {
					const x1 = srcCoord.xRight;
					const y1 = srcCoord.y;
					const x2 = dstCoord.xLeft;
					const y2 = dstCoord.y;
					const midX = dstCoord.ri === ri + 1 ? x1 + COL_GAP / 2 : x1 + COL_GAP * 0.45;
					const d =
						Math.abs(y1 - y2) < 0.5
							? `M ${x1} ${y1} H ${x2}`
							: `M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`;
					edges.push({
						d,
						x1,
						y1,
						x2,
						y2,
						kind: edgeKindFor(m, dstCoord.match),
						key: `${m.id}->${dstCoord.match.id}`,
					});
				}
			}
		}

		// 决赛 → 冠军卡片连线
		if (champion && finalMatch) {
			const x1 = finalColRight;
			const y1 = finalCenterY;
			const x2 = finalColRight + COL_GAP;
			const y2 = finalCenterY;
			edges.push({
				d: `M ${x1} ${y1} H ${x2}`,
				x1,
				y1,
				x2,
				y2,
				kind: activeTeamId && champion.id === activeTeamId ? 'highlighted' : 'decided',
				key: `${finalMatch.id}->champion`,
			});
		}

		// 季军赛放于决赛列正下方（需要额外空间避免遮挡）
		const thirdTop = thirdPlaceMatch
			? Math.max(H + 16, finalCenterY + CARD_H / 2 + 44)
			: 0;
		const totalHeight = thirdPlaceMatch
			? HEADER_H + Math.max(H, thirdTop + 20 + CARD_H + 8)
			: HEADER_H + H;

		return {
			mainRounds,
			thirdPlaceMatch,
			thirdTop,
			H,
			treeWidth,
			champion,
			isChampionship,
			finalCenterY,
			finalColRight,
			edges,
			totalHeight,
		};
	}

	// —— 交互：悬浮/锁定队伍 ——
	function computeDir(el?: HTMLElement | null): 'up' | 'down' {
		if (!el || !viewportEl) return 'up';
		const vpRect = viewportEl.getBoundingClientRect();
		const rowRect = el.getBoundingClientRect();
		return rowRect.top - vpRect.top < 200 ? 'down' : 'up';
	}

	function onTeamEnter(teamId: string | null | undefined, matchId: string, el: HTMLElement) {
		if (!teamId) return;
		hoveredTeamId = teamId;
		clearTimeout(hideTimer);
		clearTimeout(showTimer);
		const dir = computeDir(el);
		const key = `${matchId}:${teamId}`;

		if (teamCache.has(teamId)) {
			showTimer = setTimeout(() => {
				hoveredTeam = { ...teamCache.get(teamId)!, dir };
				hoverAnchorKey = key;
			}, 120);
			return;
		}
		showTimer = setTimeout(async () => {
			hoverAnchorKey = key;
			hoverLoadingId = teamId;
			try {
				const t = await api.get<any>(`/public/teams/${teamId}`);
				teamCache.set(teamId, t);
				if (hoveredTeamId === teamId) {
					hoveredTeam = { ...t, dir };
				}
			} catch {
				// 忽略已删除队伍
			} finally {
				if (hoverLoadingId === teamId) hoverLoadingId = null;
			}
		}, 160);
	}

	function onTeamLeave() {
		clearTimeout(showTimer);
		hoveredTeamId = null;
		hideTimer = setTimeout(() => {
			hoveredTeam = null;
			hoverAnchorKey = null;
		}, 150);
	}

	function cancelHide() {
		clearTimeout(hideTimer);
	}

	function onTeamClick(teamId: string | null | undefined, e: MouseEvent) {
		if (suppressClick) {
			e.preventDefault();
			e.stopPropagation();
			return;
		}
		if (!teamId) return;
		e.stopPropagation();
		pinnedTeamId = pinnedTeamId === teamId ? null : teamId;
	}

	function clearPinned() {
		pinnedTeamId = null;
	}

	async function selectSearchTeam(teamId: string) {
		pinnedTeamId = teamId;
		searchOpen = false;
		searchQuery = '';
		await tick();
		scrollTeamIntoView(teamId);
	}

	function scrollTeamIntoView(teamId: string) {
		if (!viewportEl || !contentEl) return;
		const cards = contentEl.querySelectorAll<HTMLElement>('[data-team-ids]');
		let target: HTMLElement | null = null;
		for (const c of cards) {
			const ids = c.dataset.teamIds?.split(',') ?? [];
			if (ids.includes(teamId)) target = c; // 取最新（最右）一场
		}
		if (!target) return;
		const vpRect = viewportEl.getBoundingClientRect();
		const cardRect = target.getBoundingClientRect();
		const targetLeft =
			viewportEl.scrollLeft + (cardRect.left - vpRect.left) - vpRect.width / 2 + cardRect.width / 2;
		const targetTop =
			viewportEl.scrollTop + (cardRect.top - vpRect.top) - vpRect.height / 2 + cardRect.height / 2;
		viewportEl.scrollTo({
			left: Math.max(0, targetLeft),
			top: Math.max(0, targetTop),
			behavior: 'smooth',
		});
	}

	// —— 缩放与适应屏幕 ——
	function setScale(next: number) {
		scale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, Math.round(next * 100) / 100));
	}

	function zoomBy(delta: number) {
		setScale(scale + delta);
	}

	function fitToScreen(minClamp = SCALE_MIN) {
		if (!viewportW || !contentW) return;
		const usableW = Math.max(200, viewportW - 48);
		const fit = usableW / contentW;
		setScale(Math.min(1, Math.max(minClamp, fit)));
	}

	// —— 拖拽平移（超过 5px 才激活，不吞点击） ——
	function onPointerDown(e: PointerEvent) {
		if (e.button !== 0 || !viewportEl) return;
		const target = e.target as HTMLElement | null;
		if (target?.closest('a, input, [role="tooltip"]')) return;
		dragPointerId = e.pointerId;
		dragStartX = e.clientX;
		dragStartY = e.clientY;
		dragScrollLeft = viewportEl.scrollLeft;
		dragScrollTop = viewportEl.scrollTop;
	}

	function onPointerMove(e: PointerEvent) {
		if (dragPointerId !== e.pointerId || !viewportEl) return;
		const dx = e.clientX - dragStartX;
		const dy = e.clientY - dragStartY;
		if (!isDragging) {
			if (Math.hypot(dx, dy) < 5) return;
			isDragging = true;
			suppressClick = true;
			try {
				viewportEl.setPointerCapture(e.pointerId);
			} catch {}
		}
		viewportEl.scrollLeft = dragScrollLeft - dx;
		viewportEl.scrollTop = dragScrollTop - dy;
	}

	function endDrag(e: PointerEvent) {
		if (dragPointerId !== e.pointerId) return;
		if (isDragging && viewportEl) {
			try {
				viewportEl.releasePointerCapture(e.pointerId);
			} catch {}
			setTimeout(() => {
				suppressClick = false;
			}, 40);
		}
		isDragging = false;
		dragPointerId = null;
	}

	// —— 导出高清 PNG ——
	export async function exportPng(filename?: string) {
		if (!contentEl) return;
		hoveredTeamId = null;
		hoveredTeam = null;
		hoverAnchorKey = null;
		searchOpen = false;
		const prevScale = scale;
		try {
			if (prevScale !== 1) {
				scale = 1;
				await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
			}
			const { toPng } = await import('html-to-image');
			const dataUrl = await toPng(contentEl, {
				backgroundColor: '#ffffff',
				pixelRatio: 2,
				cacheBust: true,
			});
			const link = document.createElement('a');
			link.download = filename ?? `${tournament?.name ?? 'tournix'}-bracket.png`;
			link.href = dataUrl;
			link.click();
		} finally {
			scale = prevScale;
		}
	}

	// —— 监听尺寸与 Ctrl/Meta 滚轮缩放（响应式绑定，兼容异步 stages） ——
	$effect(() => {
		const vp = viewportEl;
		const ct = contentEl;
		if (!vp || !ct) return;

		const measure = () => {
			contentW = ct.scrollWidth || ct.getBoundingClientRect().width;
			contentH = ct.scrollHeight || ct.getBoundingClientRect().height;
			viewportW = vp.clientWidth;
			if (!didInitialFit && contentW > 0 && viewportW > 0) {
				didInitialFit = true;
				if (contentW + 48 > viewportW) {
					fitToScreen(0.72);
				}
			}
		};

		const ro = new ResizeObserver(measure);
		ro.observe(ct);
		ro.observe(vp);
		requestAnimationFrame(measure);

		const onWheel = (e: WheelEvent) => {
			if (!e.ctrlKey && !e.metaKey) return;
			e.preventDefault();
			const step = e.deltaY < 0 ? 0.1 : -0.1;
			setScale(scale + step);
		};
		vp.addEventListener('wheel', onWheel, { passive: false });

		return () => {
			ro.disconnect();
			vp.removeEventListener('wheel', onWheel);
		};
	});

	onMount(() => {
		const onDocClick = (e: MouseEvent) => {
			if (searchOpen && searchWrapEl && !searchWrapEl.contains(e.target as Node)) {
				searchOpen = false;
			}
		};
		document.addEventListener('click', onDocClick);

		return () => {
			document.removeEventListener('click', onDocClick);
			clearTimeout(showTimer);
			clearTimeout(hideTimer);
		};
	});

	// 切换阶段时重新测算尺寸
	$effect(() => {
		selectedStageIdx;
		stages.length;
		tick().then(() => {
			if (contentEl) {
				contentW = contentEl.scrollWidth;
				contentH = contentEl.scrollHeight;
			}
		});
	});
</script>

{#snippet teamAvatar(team: any)}
	{@const url = logoUrlOf(team)}
	{@const emoji = logoEmojiOf(team)}
	{#if url && !brokenLogos[url]}
		<img
			src={url}
			alt=""
			class="w-4 h-4 object-contain shrink-0 bg-white"
			loading="lazy"
			onerror={() => markLogoBroken(url)}
		/>
	{:else if emoji}
		<span class="w-4 h-4 shrink-0 flex items-center justify-center text-xs leading-none" aria-hidden="true">
			{emoji}
		</span>
	{/if}
{/snippet}

{#snippet matchCard(m: any, opts: { isFinal?: boolean; matchTag?: string; width?: number } = {})}
	{@const winner = getWinner(m)}
	{@const summary = gamesSummary(m)}
	{@const ongoing = m.status === 'in_progress'}
	{@const walk = m.status === 'walkthrough'}
	{@const completed = m.status === 'completed'}
	{@const isWaiting = m.status === 'pending' && !!m.team1 && !!m.team2}
	{@const isForfeit = walk && !!m.team1 && !!m.team2}
	{@const isBye = walk && (!m.team1 || !m.team2)}
	{@const t1Win = !!(winner && m.team1 && winner.id === m.team1.id)}
	{@const t2Win = !!(winner && m.team2 && winner.id === m.team2.id)}
	{@const t1Tracked = !!(activeTeamId && m.team1?.id === activeTeamId)}
	{@const t2Tracked = !!(activeTeamId && m.team2?.id === activeTeamId)}
	{@const cardTracked = t1Tracked || t2Tracked}
	{@const dimmed = !!activeTeamId && !cardTracked}
	{@const hasHover =
		(!!m.team1?.id && hoverAnchorKey === `${m.id}:${m.team1.id}`) ||
		(!!m.team2?.id && hoverAnchorKey === `${m.id}:${m.team2.id}`)}
	{@const shortTime = !summary && m.status === 'pending' ? formatShortTime(m.scheduled_at ?? m.scheduledAt) : ''}
	{@const scoreEmpty = !ongoing && !completed && !walk && (m.team1_score ?? 0) === 0 && (m.team2_score ?? 0) === 0}
	{@const t1ScoreLabel = isForfeit && t1Win ? 'W' : isBye && t1Win ? 'BYE' : scoreEmpty ? '—' : String(m.team1_score ?? 0)}
	{@const t2ScoreLabel = isForfeit && t2Win ? 'W' : isBye && t2Win ? 'BYE' : scoreEmpty ? '—' : String(m.team2_score ?? 0)}
	{@const hoverSeed =
		hoveredTeam?.id && hoveredTeam.id === m.team1?.id
			? m.team1?.seed
			: hoveredTeam?.id && hoveredTeam.id === m.team2?.id
				? m.team2?.seed
				: null}
	<div
		data-match-id={m.id}
		data-team-ids={[m.team1?.id, m.team2?.id].filter(Boolean).join(',')}
		class="match-card relative bg-white rounded-lg overflow-visible font-sans transition-all duration-150 select-none border
			{cardTracked
			? 'border-red-500 ring-2 ring-red-500/20 shadow-md'
			: ongoing
				? 'border-red-400 shadow-sm'
				: 'border-zinc-200 shadow-xs hover:border-zinc-300 hover:shadow-sm'}
			{dimmed ? 'opacity-35' : 'opacity-100'}
			{hasHover ? 'z-40' : cardTracked ? 'z-20' : 'z-10'}"
		style="width:{opts.width ?? (opts.isFinal ? COL_W_FINAL : COL_W)}px; height:{CARD_H}px;"
	>
		<!-- 顶栏元信息条（h-5 = 20px，彻底消除徽章重叠） -->
		<div class="h-5 px-2.5 flex items-center justify-between gap-2 bg-zinc-50 border-b border-zinc-100 rounded-t-[7px] text-[10px] leading-none">
			<div class="flex items-center gap-1.5 min-w-0 truncate text-zinc-500 font-medium tabular-nums">
				{#if opts.matchTag}
					<span class="font-semibold text-zinc-800 uppercase">{opts.matchTag}</span>
				{/if}
				{#if summary}
					<span>{summary}</span>
				{:else if shortTime}
					<span>{shortTime}</span>
				{/if}
			</div>
			<div class="shrink-0 font-semibold uppercase tracking-wide flex items-center gap-1">
				{#if ongoing}
					<span class="w-1.5 h-1.5 rounded-full bg-red-600 status-dot" aria-hidden="true"></span>
					<span class="text-red-600">LIVE</span>
				{:else if isForfeit}
					<span class="text-amber-600">弃权 W/O</span>
				{:else if isBye}
					<span class="text-zinc-400">轮空 BYE</span>
				{:else if completed}
					<span class="text-zinc-500">完赛</span>
				{:else if isWaiting}
					<span class="text-emerald-600">待赛</span>
				{:else}
					<span class="text-zinc-300">TBD</span>
				{/if}
			</div>
		</div>

		<!-- Team 1 行（34px） -->
		<div
			class="h-[34px] flex items-center cursor-pointer transition-colors duration-150 relative
				{t1Tracked ? 'bg-accent/10' : 'hover:bg-neutral-50'}
				{t1Win ? 'font-black text-black' : t2Win ? 'text-neutral-400 font-medium' : 'font-bold text-black'}"
			onmouseenter={(e) => onTeamEnter(m.team1?.id, m.id, e.currentTarget as HTMLElement)}
			onmouseleave={onTeamLeave}
			onclick={(e) => onTeamClick(m.team1?.id, e)}
			role="button"
			tabindex="0"
			onkeydown={(e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					if (m.team1?.id) pinnedTeamId = pinnedTeamId === m.team1.id ? null : m.team1.id;
				}
			}}
		>
			{#if t1Win}
				<span class="w-[3px] h-full shrink-0 {t1Tracked ? 'bg-accent' : 'bg-black'}" aria-hidden="true"></span>
			{:else if t1Tracked}
				<span class="w-[3px] h-full shrink-0 bg-accent" aria-hidden="true"></span>
			{:else}
				<span class="w-[3px] h-full shrink-0" aria-hidden="true"></span>
			{/if}
			<div class="flex-1 min-w-0 flex items-center gap-1.5 px-2">
				<span class="w-5 shrink-0 text-[10px] font-bold text-neutral-400 tabular-nums">
					{m.team1?.seed != null ? `#${m.team1.seed}` : ''}
				</span>
				{@render teamAvatar(m.team1)}
				<span class="flex-1 min-w-0 truncate text-xs {!m.team1 ? 'italic font-normal text-neutral-400' : ''}">
					{m.team1 ? m.team1.name : 'TBD'}
				</span>
			</div>
			<div
				class="w-9 h-full shrink-0 border-l border-zinc-100 flex items-center justify-center tabular-nums font-bold
					{isBye && t1Win ? 'text-[9px]' : 'text-sm'}
					{t1Win
					? t1Tracked
						? 'bg-red-600 text-white'
						: 'bg-zinc-950 text-white'
					: ongoing
						? 'bg-red-50 text-red-600'
						: t2Win
							? 'bg-zinc-50 text-zinc-400'
							: scoreEmpty
								? 'bg-white text-zinc-300'
								: 'bg-white text-zinc-900'}"
			>
				{t1ScoreLabel}
			</div>
		</div>

		<!-- Team 2 行（34px） -->
		<div
			class="h-[34px] border-t border-zinc-100 flex items-center cursor-pointer transition-colors duration-150 relative rounded-b-[7px] overflow-hidden
				{t2Tracked ? 'bg-red-50' : 'hover:bg-zinc-50'}
				{t2Win ? 'font-bold text-zinc-950' : t1Win ? 'text-zinc-400 font-normal' : 'font-semibold text-zinc-800'}"
			onmouseenter={(e) => onTeamEnter(m.team2?.id, m.id, e.currentTarget as HTMLElement)}
			onmouseleave={onTeamLeave}
			onclick={(e) => onTeamClick(m.team2?.id, e)}
			role="button"
			tabindex="0"
			onkeydown={(e) => {
				if (e.key === 'Enter' || e.key === ' ') {
					e.preventDefault();
					if (m.team2?.id) pinnedTeamId = pinnedTeamId === m.team2.id ? null : m.team2.id;
				}
			}}
		>
			{#if t2Win}
				<span class="w-[3px] h-full shrink-0 {t2Tracked ? 'bg-accent' : 'bg-black'}" aria-hidden="true"></span>
			{:else if t2Tracked}
				<span class="w-[3px] h-full shrink-0 bg-accent" aria-hidden="true"></span>
			{:else}
				<span class="w-[3px] h-full shrink-0" aria-hidden="true"></span>
			{/if}
			<div class="flex-1 min-w-0 flex items-center gap-1.5 px-2">
				<span class="w-5 shrink-0 text-[10px] font-bold text-neutral-400 tabular-nums">
					{m.team2?.seed != null ? `#${m.team2.seed}` : ''}
				</span>
				{@render teamAvatar(m.team2)}
				<span class="flex-1 min-w-0 truncate text-xs {!m.team2 ? 'italic font-normal text-neutral-400' : ''}">
					{m.team2 ? m.team2.name : 'TBD'}
				</span>
			</div>
			<div
				class="w-9 h-full shrink-0 border-l border-zinc-100 flex items-center justify-center tabular-nums font-bold
					{isBye && t2Win ? 'text-[9px]' : 'text-sm'}
					{t2Win
					? t2Tracked
						? 'bg-red-600 text-white'
						: 'bg-zinc-950 text-white'
					: ongoing
						? 'bg-red-50 text-red-600'
						: t1Win
							? 'bg-zinc-50 text-zinc-400'
							: scoreEmpty
								? 'bg-white text-zinc-300'
								: 'bg-white text-zinc-900'}"
			>
				{t2ScoreLabel}
			</div>
		</div>

		<!-- 悬浮战队卡片 -->
		{#if hasHover}
			<div
				role="tooltip"
				class="absolute z-50 left-1/2 -translate-x-1/2 w-56 rounded-xl bg-zinc-950 text-white border border-zinc-800 shadow-xl p-3.5 tooltip-enter
					{hoveredTeam?.dir === 'down' ? 'top-full mt-2' : 'bottom-full mb-2'}"
				onmouseenter={cancelHide}
				onmouseleave={onTeamLeave}
			>
				{#if hoveredTeam && hoverAnchorKey === `${m.id}:${hoveredTeam.id}`}
					<div class="flex items-center gap-2.5 mb-2 min-w-0">
						{#if hoveredTeam.logoUrl && !brokenLogos[hoveredTeam.logoUrl]}
							<img
								src={hoveredTeam.logoUrl}
								alt={hoveredTeam.name}
								class="w-7 h-7 object-contain bg-white border border-white/30 shrink-0"
								onerror={() => markLogoBroken(hoveredTeam!.logoUrl!)}
							/>
						{:else if hoveredTeam.logoEmoji}
							<span class="w-7 h-7 flex items-center justify-center border border-white/30 shrink-0 text-base leading-none">
								{hoveredTeam.logoEmoji}
							</span>
						{:else}
							<span class="w-7 h-7 shrink-0 flex items-center justify-center border border-white/40 text-[11px] font-black">
								{hoveredTeam.name.slice(0, 1)}
							</span>
						{/if}
						<div class="min-w-0 flex-1">
							<div class="font-black text-sm truncate">{hoveredTeam.name}</div>
							{#if hoverSeed != null}
								<div class="text-[10px] font-bold text-white/50 uppercase tracking-wider">种子 #{hoverSeed}</div>
							{/if}
						</div>
					</div>
					{#if hoveredTeam.players?.length}
						<div class="border-t border-white/20 pt-1.5 space-y-1 max-h-32 overflow-hidden">
							{#each hoveredTeam.players as p}
								<div class="flex items-center gap-1.5 text-[11px] font-bold text-white/90 min-w-0">
									{#if p.isCaptain}
										<Star size={9} fill="currentColor" class="shrink-0 text-accent" aria-label="队长" />
									{:else}
										<span class="w-[9px] shrink-0" aria-hidden="true"></span>
									{/if}
									<span class="truncate">{p.name || '未命名选手'}</span>
								</div>
							{/each}
						</div>
					{:else}
						<p class="border-t border-white/20 pt-1.5 text-[11px] text-white/60 font-bold">暂无成员信息</p>
					{/if}
					<div class="mt-2 pt-1.5 border-t border-white/20 flex items-center justify-between text-[10px] font-bold">
						<span class="text-white/50">点击队伍行锁定路径</span>
						<a
							href="/teams/{hoveredTeam.id}"
							onclick={(e) => e.stopPropagation()}
							class="inline-flex items-center gap-1 font-black text-white hover:text-accent transition-colors duration-150"
						>
							战队主页
							<ArrowRight size={10} class="shrink-0" aria-hidden="true" />
						</a>
					</div>
				{:else if hoverLoadingId}
					<div class="space-y-1.5 animate-pulse" aria-label="加载中">
						<div class="flex items-center gap-2.5">
							<div class="w-7 h-7 bg-white/20 shrink-0"></div>
							<div class="h-3.5 flex-1 bg-white/20"></div>
						</div>
						<div class="h-2.5 bg-white/10"></div>
						<div class="h-2.5 bg-white/10 w-2/3"></div>
					</div>
				{/if}
			</div>
		{/if}
	</div>
{/snippet}

{#snippet elimStageView(stage: any)}
	{@const layout = computeElimLayout(stage)}
	{@const hasHighlight = !!activeTeamId}
	{@const edgesUndecided = layout.edges.filter((e) => e.kind === 'undecided')}
	{@const edgesDecided = layout.edges.filter((e) => e.kind === 'decided')}
	{@const edgesPotential = layout.edges.filter((e) => e.kind === 'potential')}
	{@const edgesHighlighted = layout.edges.filter((e) => e.kind === 'highlighted')}
	<div class="flex flex-col shrink-0 {stage.type === 'losers_bracket' ? 'rounded-xl bg-zinc-50 border border-zinc-200 p-4' : ''}">
		<div class="mb-3 pb-2 border-b border-zinc-200 flex items-center gap-2">
			<span
				class="w-2 h-2 rounded-full shrink-0 {stage.type === 'losers_bracket' || stage.type === 'grand_final'
					? 'bg-red-600'
					: stage.type === 'winners_bracket' && tournament?.format !== 'single_elim'
						? 'bg-zinc-900'
						: 'bg-zinc-400'}"
				aria-hidden="true"
			></span>
			<h3 class="font-bold text-sm md:text-base tracking-tight text-zinc-900">{stage.name}</h3>
			{#if stage.type === 'winners_bracket' && tournament?.format !== 'single_elim'}
				<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-zinc-900 text-white">胜者组</span>
			{:else if stage.type === 'losers_bracket'}
				<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-600 text-white">败者组</span>
			{:else if stage.type === 'grand_final'}
				<span class="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-600 text-white">总决赛</span>
			{/if}
		</div>

		<div class="relative shrink-0" style="width:{layout.treeWidth}px; height:{layout.totalHeight}px;">
			<!-- 轮次标题栏 -->
			{#each layout.mainRounds as r}
				<div
					class="absolute top-0 h-8 flex items-center justify-between px-3 rounded-lg bg-zinc-100 text-zinc-700 text-[11px] font-semibold tracking-wide"
					style="left:{r.colX}px; width:{r.colW}px;"
				>
					<span class="truncate">{r.label}</span>
					<span class="text-[10px] font-medium text-zinc-400 tabular-nums shrink-0">{r.matches.length} 场</span>
				</div>
			{/each}

			{#if layout.champion}
				<div
					class="absolute top-0 h-8 flex items-center gap-1.5 px-3 rounded-lg bg-zinc-950 text-white text-[11px] font-semibold tracking-wide"
					style="left:{layout.finalColRight + COL_GAP}px; width:{CHAMP_W}px;"
				>
					<Trophy size={12} class="text-red-500 shrink-0" aria-hidden="true" />
					<span>冠军</span>
				</div>
			{/if}

			<!-- 单一 SVG 连线层（三层叠加，Painter's Order） -->
			<svg
				class="absolute left-0 pointer-events-none overflow-visible"
				style="top:{HEADER_H}px; width:{layout.treeWidth}px; height:{layout.H}px;"
				viewBox="0 0 {layout.treeWidth} {layout.H}"
				aria-hidden="true"
			>
				<!-- Layer 1: 未决路线（虚线） -->
				{#each edgesUndecided as edge (edge.key)}
					<path
						d={edge.d}
						fill="none"
						stroke="#a3a3a3"
						stroke-width="1.5"
						stroke-dasharray="4 3"
						opacity={hasHighlight ? 0.22 : 1}
					/>
				{/each}
				<!-- Layer 2: 已决晋级（实黑线） -->
				{#each edgesDecided as edge (edge.key)}
					<path
						d={edge.d}
						fill="none"
						stroke="#000000"
						stroke-width="2"
						opacity={hasHighlight ? 0.2 : 1}
					/>
				{/each}
				<!-- Layer 2.5: 待赛潜在晋级路线（红色虚线） -->
				{#each edgesPotential as edge (edge.key)}
					<path
						d={edge.d}
						fill="none"
						stroke="#dc2626"
						stroke-width="2"
						stroke-dasharray="5 3"
					/>
					<rect x={edge.x1 - 2} y={edge.y1 - 2} width="4" height="4" fill="#dc2626" />
				{/each}
				<!-- Layer 3: 高亮追踪路径（红线置顶 + 方点） -->
				{#each edgesHighlighted as edge (edge.key)}
					<path d={edge.d} fill="none" stroke="#dc2626" stroke-width="2.5" />
					<rect x={edge.x1 - 2} y={edge.y1 - 2} width="4" height="4" fill="#dc2626" />
					<rect x={edge.x2 - 2} y={edge.y2 - 2} width="4" height="4" fill="#dc2626" />
				{/each}
			</svg>

			<!-- 比赛卡片 -->
			{#each layout.mainRounds as r}
				{#each r.matches as m, mi (m.id)}
					{@const centerY = (mi + 0.5) * r.pitch}
					{@const tag = r.isLast ? (r.matches.length === 1 && layout.isChampionship ? '决赛' : `M${mi + 1}`) : `M${mi + 1}`}
					<div
						class="absolute"
						style="left:{r.colX}px; top:{HEADER_H + centerY - CARD_H / 2}px;"
					>
						{@render matchCard(m, { isFinal: r.isLast && mi === 0, matchTag: tag, width: r.colW })}
					</div>
				{/each}
			{/each}

			<!-- 季军赛独立卡片（置放于决赛列正下方） -->
			{#if layout.thirdPlaceMatch}
				{@const finalR = layout.mainRounds[layout.mainRounds.length - 1]}
				<div
					class="absolute"
					style="left:{finalR.colX}px; top:{HEADER_H + layout.thirdTop}px;"
				>
					<div class="text-[10px] font-black uppercase tracking-wider text-neutral-500 mb-1.5 flex items-center gap-1.5">
						<span class="w-1.5 h-1.5 bg-neutral-400 inline-block" aria-hidden="true"></span>
						季军赛 · 3RD PLACE
					</div>
					{@render matchCard(layout.thirdPlaceMatch, { matchTag: '3RD', width: finalR.colW })}
				</div>
			{/if}

			<!-- 冠军聚光灯卡片 -->
			{#if layout.champion}
				{@const champ = layout.champion}
				{@const champUrl = logoUrlOf(champ)}
				{@const champEmoji = logoEmojiOf(champ)}
				{@const isChampTracked = activeTeamId === champ.id}
				<div
					data-team-ids={champ.id}
					class="absolute rounded-xl overflow-hidden border {isChampTracked ? 'border-red-500 ring-2 ring-red-500/20 shadow-lg' : 'border-zinc-900 shadow-md'} bg-white transition-opacity duration-150 {activeTeamId && !isChampTracked ? 'opacity-35' : 'opacity-100'}"
					style="left:{layout.finalColRight + COL_GAP}px; top:{HEADER_H + layout.finalCenterY - 56}px; width:{CHAMP_W}px;"
				>
					<div class="bg-zinc-950 text-white px-3.5 py-2 flex items-center gap-1.5 border-b border-red-600/80">
						<Trophy size={13} class="text-red-500 shrink-0" aria-hidden="true" />
						<span class="text-[10px] font-semibold uppercase tracking-widest">CHAMPION · 冠军</span>
					</div>
					<div class="p-3 flex items-center gap-2.5 min-w-0">
						{#if champUrl && !brokenLogos[champUrl]}
							<img
								src={champUrl}
								alt={champ.name}
								class="w-9 h-9 object-contain border border-black/20 bg-white shrink-0"
								onerror={() => markLogoBroken(champUrl)}
							/>
						{:else if champEmoji}
							<span class="w-9 h-9 flex items-center justify-center border border-black/20 text-lg shrink-0">{champEmoji}</span>
						{:else}
							<span class="w-9 h-9 flex items-center justify-center bg-black text-white font-black text-sm shrink-0">
								{champ.name?.slice(0, 1) ?? 'W'}
							</span>
						{/if}
						<div class="min-w-0 flex-1">
							<div class="font-black text-sm text-black truncate">{champ.name}</div>
							<div class="flex items-center justify-between gap-2 mt-0.5">
								<span class="text-[10px] font-bold text-neutral-400 tabular-nums">
									{champ.seed != null ? `种子 #${champ.seed}` : '总冠军'}
								</span>
								{#if champ.id}
									<a
										href="/teams/{champ.id}"
										onclick={(e) => e.stopPropagation()}
										class="text-[10px] font-black text-black hover:text-accent underline underline-offset-2 shrink-0"
									>
										主页 →
									</a>
								{/if}
							</div>
						</div>
					</div>
				</div>
			{/if}
		</div>
	</div>
{/snippet}

{#snippet swissStageView(stage: any)}
	{@const rounds = (stage.rounds ?? []).filter((r: any) => (r.matches ?? []).length > 0)}
	{@const teams = getRoundRobinTeams(stage)}
	{@const standings = buildStandings(stage, teams)}
	<div class="flex flex-col shrink-0">
		<div class="mb-3 border-b-2 border-black pb-1.5 flex items-center gap-2">
			<span class="w-2.5 h-2.5 bg-neutral-500 shrink-0" aria-hidden="true"></span>
			<h3 class="font-black text-sm md:text-base tracking-tight">{stage.name}</h3>
		</div>
		<div class="flex gap-8 items-start">
			<div class="flex gap-6">
				{#each rounds as round}
					<div class="flex flex-col gap-3 shrink-0">
						<div class="h-8 flex items-center justify-between px-2 border-b-2 border-black bg-neutral-50 text-[11px] font-black uppercase tracking-wider">
							<span>第 {round.round} 轮</span>
							<span class="text-[10px] font-bold text-neutral-400 tabular-nums">{round.matches.length} 场</span>
						</div>
						{#each sortRound(round.matches) as m, mi (m.id)}
							{@render matchCard(m, { matchTag: `M${mi + 1}` })}
						{/each}
					</div>
				{/each}
			</div>
			{#if standings.length > 0}
				<div class="shrink-0">
					<div class="h-8 flex items-center px-2 border-b-2 border-black bg-neutral-50 text-[11px] font-black uppercase tracking-wider mb-3">
						积分榜
					</div>
					<div class="border border-black bg-white overflow-x-auto">
						<table class="border-collapse text-sm">
							<thead>
								<tr class="bg-black text-white">
									<th class="px-3 py-2 text-left font-bold">排名</th>
									<th class="px-3 py-2 text-left font-bold">队伍</th>
									<th class="px-3 py-2 text-center font-bold">胜</th>
									<th class="px-3 py-2 text-center font-bold">负</th>
									<th class="px-3 py-2 text-center font-bold">净胜</th>
									<th class="px-3 py-2 text-center font-bold">积分</th>
								</tr>
							</thead>
							<tbody>
								{#each standings as s, i}
									<tr class="border-t border-black {activeTeamId === s.team.id ? 'bg-accent/10' : ''}">
										<td class="px-3 py-2 font-bold tabular-nums">{i + 1}</td>
										<td class="px-3 py-2 font-bold whitespace-nowrap">{s.team.name}</td>
										<td class="px-3 py-2 text-center tabular-nums">{s.w}</td>
										<td class="px-3 py-2 text-center tabular-nums">{s.l}</td>
										<td class="px-3 py-2 text-center tabular-nums">{s.gd > 0 ? `+${s.gd}` : s.gd}</td>
										<td class="px-3 py-2 text-center font-black tabular-nums">{s.pts}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				</div>
			{/if}
		</div>
	</div>
{/snippet}

{#snippet rrStageView(stage: any)}
	{@const teams = getRoundRobinTeams(stage)}
	{@const standings = buildStandings(stage, teams)}
	<div class="flex flex-col gap-6 shrink-0">
		<div class="border-b-2 border-black pb-1.5 flex items-center gap-2">
			<span class="w-2.5 h-2.5 bg-neutral-500 shrink-0" aria-hidden="true"></span>
			<h3 class="font-black text-sm md:text-base tracking-tight">{stage.name}</h3>
		</div>
		<div class="border border-black bg-white overflow-x-auto">
			<table class="border-collapse text-sm">
				<thead>
					<tr class="bg-black text-white">
						<th class="px-3 py-2 text-left font-bold sticky left-0 bg-black z-10">队伍</th>
						{#each teams as t}
							<th class="px-3 py-2 text-center font-bold min-w-[64px]">
								<div class="max-w-[80px] truncate mx-auto" title={t.name}>{t.name}</div>
							</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each teams as rowTeam, i}
						<tr class="border-t border-black">
							<td class="px-3 py-2 font-bold bg-neutral-100 whitespace-nowrap sticky left-0 z-10">
								{rowTeam.name}
							</td>
							{#each teams as colTeam, j}
								{@const m = i === j ? null : findMatchBetween(stage, rowTeam.id, colTeam.id)}
								<td class="px-3 py-2 text-center border-l border-neutral-300">
									{#if i === j}
										<span class="text-neutral-400">—</span>
									{:else if i < j && m && (m.status === 'completed' || m.status === 'walkthrough')}
										<span class="font-bold tabular-nums">{cellScore(m, rowTeam.id)}</span>
									{:else if i < j && m}
										<span class="text-neutral-400 text-xs">待赛</span>
									{:else}
										<span class="text-neutral-300">·</span>
									{/if}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<div>
			<div class="text-xs text-neutral-500 font-bold uppercase tracking-wider mb-2">积分榜</div>
			<div class="border border-black bg-white overflow-x-auto">
				<table class="border-collapse text-sm w-full">
					<thead>
						<tr class="bg-black text-white">
							<th class="px-3 py-2 text-left font-bold">排名</th>
							<th class="px-3 py-2 text-left font-bold">队伍</th>
							<th class="px-3 py-2 text-center font-bold">胜</th>
							<th class="px-3 py-2 text-center font-bold">平</th>
							<th class="px-3 py-2 text-center font-bold">负</th>
							<th class="px-3 py-2 text-center font-bold">积分</th>
						</tr>
					</thead>
					<tbody>
						{#each standings as s, i}
							<tr class="border-t border-black">
								<td class="px-3 py-2 font-bold tabular-nums">{i + 1}</td>
								<td class="px-3 py-2 font-bold">{s.team.name}</td>
								<td class="px-3 py-2 text-center tabular-nums">{s.w}</td>
								<td class="px-3 py-2 text-center tabular-nums">{s.d}</td>
								<td class="px-3 py-2 text-center tabular-nums">{s.l}</td>
								<td class="px-3 py-2 text-center font-black tabular-nums">{s.pts}</td>
							</tr>
						{/each}
						{#if standings.length === 0}
							<tr class="border-t border-black">
								<td colspan="6" class="px-3 py-4 text-center text-neutral-400">暂无已完成比赛</td>
							</tr>
						{/if}
					</tbody>
				</table>
			</div>
		</div>
	</div>
{/snippet}

{#snippet renderStage(stage: any)}
	{#if stage.type === 'swiss'}
		{@render swissStageView(stage)}
	{:else if stage.type === 'round_robin'}
		{@render rrStageView(stage)}
	{:else}
		{@render elimStageView(stage)}
	{/if}
{/snippet}

{#if normStages.length === 0}
	<EmptyState icon={GitFork} title="暂无赛程数据" class="py-16" />
{:else}
	<div class="rounded-xl border border-zinc-200 bg-white shadow-xs flex flex-col overflow-hidden">
		<!-- 统一工具栏 -->
		<div class="border-b border-zinc-200 bg-zinc-50/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
			<div class="flex flex-wrap items-center gap-2 min-w-0">
				<!-- 阶段筛选胶囊（多阶段时显示） -->
				{#if normStages.length > 1}
					<div class="flex items-center rounded-lg border border-zinc-200 bg-white p-0.5 shadow-xs" role="tablist" aria-label="阶段筛选">
						<button
							type="button"
							role="tab"
							aria-selected={selectedStageIdx === -1}
							onclick={() => (selectedStageIdx = -1)}
							class="px-2.5 py-1 rounded-md text-xs font-semibold transition-colors duration-150 whitespace-nowrap {selectedStageIdx === -1 ? 'bg-zinc-950 text-white' : 'text-zinc-600 hover:bg-zinc-100'}"
						>
							全部阶段
						</button>
						{#each normStages as s, si}
							<button
								type="button"
								role="tab"
								aria-selected={selectedStageIdx === si}
								onclick={() => (selectedStageIdx = si)}
								class="px-2.5 py-1 rounded-md text-xs font-semibold transition-colors duration-150 whitespace-nowrap {selectedStageIdx === si ? 'bg-zinc-950 text-white' : 'text-zinc-600 hover:bg-zinc-100'}"
							>
								{s.name}
							</button>
						{/each}
					</div>
				{/if}

				<!-- 战队搜索 / 路径追踪 -->
				{#if allTeams.length > 0}
					<div class="relative" bind:this={searchWrapEl}>
						<button
							type="button"
							onclick={() => (searchOpen = !searchOpen)}
							class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 hover:border-zinc-300 shadow-xs transition-colors duration-150 whitespace-nowrap"
						>
							<Search size={12} class="shrink-0 text-zinc-400" aria-hidden="true" />
							<span>定位战队</span>
						</button>
						{#if searchOpen}
							<div class="absolute left-0 top-full mt-1.5 w-60 rounded-xl bg-white border border-zinc-200 shadow-xl z-50 overflow-hidden">
								<div class="p-2.5 border-b border-zinc-100 flex items-center gap-2">
									<Search size={13} class="text-zinc-400 shrink-0" aria-hidden="true" />
									<input
										type="text"
										bind:value={searchQuery}
										placeholder="搜索队伍名或种子..."
										class="w-full text-xs font-medium outline-none bg-transparent text-zinc-900 placeholder:text-zinc-400"
										aria-label="搜索队伍"
									/>
								</div>
								<div class="max-h-56 overflow-y-auto divide-y divide-zinc-100">
									{#each filteredTeams as t (t.id)}
										<button
											type="button"
											onclick={() => selectSearchTeam(t.id)}
											class="w-full px-3 py-2 text-left text-xs font-medium flex items-center gap-2 hover:bg-zinc-50 transition-colors {pinnedTeamId === t.id ? 'bg-red-50 text-red-600 font-semibold' : 'text-zinc-800'}"
										>
											<span class="w-6 text-[10px] text-zinc-400 tabular-nums shrink-0">{t.seed != null ? `#${t.seed}` : ''}</span>
											{@render teamAvatar(t)}
											<span class="flex-1 min-w-0 truncate">{t.name}</span>
										</button>
									{/each}
									{#if filteredTeams.length === 0}
										<div class="px-3 py-4 text-center text-xs text-zinc-400 font-medium">未找到匹配队伍</div>
									{/if}
								</div>
							</div>
						{/if}
					</div>
				{/if}

				{#if pinnedTeam}
					<button
						type="button"
						onclick={clearPinned}
						class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-semibold bg-red-600 text-white hover:bg-zinc-900 transition-colors whitespace-nowrap shadow-xs"
						title="点击取消锁定路径"
					>
						<span>追踪中: {pinnedTeam.name}</span>
						<X size={12} class="shrink-0" aria-hidden="true" />
					</button>
				{/if}
			</div>

			<div class="flex flex-wrap items-center gap-2 shrink-0">
				{#if onRefresh}
					<div class="flex items-center rounded-lg border border-zinc-200 bg-white overflow-hidden shadow-xs">
						<button
							type="button"
							onclick={() => onRefresh?.()}
							disabled={refreshing}
							class="px-2.5 py-1.5 text-xs font-semibold text-zinc-700 inline-flex items-center gap-1 hover:bg-zinc-50 disabled:opacity-50 transition-colors whitespace-nowrap"
							title="立即刷新赛程"
						>
							<RefreshCw size={12} class="{refreshing ? 'animate-spin' : ''} shrink-0" aria-hidden="true" />
							<span class="hidden sm:inline">刷新</span>
						</button>
						{#if onToggleAutoRefresh}
							<button
								type="button"
								onclick={onToggleAutoRefresh}
								class="px-2.5 py-1.5 text-xs font-semibold border-l border-zinc-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap {autoRefresh ? 'bg-zinc-950 text-white' : 'bg-white text-zinc-600 hover:bg-zinc-50'}"
								aria-pressed={autoRefresh}
							>
								<span class="w-1.5 h-1.5 rounded-full {autoRefresh ? 'bg-red-500 status-dot' : 'bg-zinc-300'}" aria-hidden="true"></span>
								<span>15s 自动</span>
							</button>
						{/if}
					</div>
				{/if}

				<!-- 缩放控件 -->
				<div class="flex items-center rounded-lg border border-zinc-200 bg-white overflow-hidden shadow-xs">
					<button
						type="button"
						onclick={() => zoomBy(-0.1)}
						class="px-2.5 py-1.5 text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950 transition-colors"
						aria-label="缩小"
					>
						<ZoomOut size={13} aria-hidden="true" />
					</button>
					<button
						type="button"
						onclick={() => setScale(1)}
						class="px-2 py-1.5 text-xs font-semibold border-x border-zinc-200 tabular-nums text-zinc-800 hover:bg-zinc-50 transition-colors min-w-[46px]"
						aria-label="重置缩放为 100%"
					>
						{Math.round(scale * 100)}%
					</button>
					<button
						type="button"
						onclick={() => zoomBy(0.1)}
						class="px-2.5 py-1.5 text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950 transition-colors"
						aria-label="放大"
					>
						<ZoomIn size={13} aria-hidden="true" />
					</button>
					<button
						type="button"
						onclick={() => fitToScreen(SCALE_MIN)}
						class="px-2.5 py-1.5 text-xs font-semibold text-zinc-700 border-l border-zinc-200 inline-flex items-center gap-1 hover:bg-zinc-50 transition-colors whitespace-nowrap"
						title="适应屏幕宽度"
					>
						<Maximize2 size={11} class="shrink-0" aria-hidden="true" />
						<span class="hidden sm:inline">适应屏幕</span>
					</button>
				</div>

				{#if embedded && tournament?.id}
					<a
						href="/tournaments/{tournament.id}/bracket"
						class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-950 text-white hover:bg-red-600 transition-colors whitespace-nowrap shadow-xs"
					>
						<span>全屏树状图</span>
						<ExternalLink size={11} class="shrink-0" aria-hidden="true" />
					</a>
				{/if}
			</div>
		</div>

		<!-- 可拖拽、可缩放画布视口 -->
		<div
			bind:this={viewportEl}
			role="region"
			aria-label="可拖拽缩放赛程图画布"
			onpointerdown={onPointerDown}
			onpointermove={onPointerMove}
			onpointerup={endDrag}
			onpointercancel={endDrag}
			class="overflow-auto bg-white {embedded ? 'max-h-[680px]' : 'min-h-[420px]'} {isDragging ? 'cursor-grabbing' : 'cursor-grab'} p-5 md:p-6"
			style="background-image: radial-gradient(rgba(0,0,0,0.06) 1px, transparent 1px); background-size: 16px 16px;"
		>
			<div
				style={contentW > 0 && contentH > 0
					? `width:${Math.ceil(contentW * scale)}px; height:${Math.ceil(contentH * scale)}px;`
					: ''}
			>
				<div
					bind:this={contentEl}
					class="w-max origin-top-left"
					style="transform: scale({scale}); transform-origin: top left;"
				>
					{#if useDoubleElimLayout}
						<div class="flex gap-14 items-center">
							<div class="flex flex-col gap-10">
								{#if deWinners}
									{@render renderStage(deWinners)}
								{/if}
								{#if deLosers}
									{@render renderStage(deLosers)}
								{/if}
							</div>
							{#if deGrandFinal}
								<div class="shrink-0">
									{@render renderStage(deGrandFinal)}
								</div>
							{/if}
							{#each deOthers as otherStage}
								{@render renderStage(otherStage)}
							{/each}
						</div>
					{:else}
						<div class="flex gap-12 items-start">
							{#each visibleStages as stage}
								{@render renderStage(stage)}
							{/each}
						</div>
					{/if}
				</div>
			</div>
		</div>

		<!-- 图例栏 -->
		<div class="border-t border-zinc-200 bg-zinc-50/80 px-4 py-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] font-medium text-zinc-500">
			<span class="inline-flex items-center gap-1.5">
				<span class="w-4 h-[2px] bg-black inline-block"></span>
				已决晋级
			</span>
			<span class="inline-flex items-center gap-1.5">
				<span class="w-4 h-0 border-t-[1.5px] border-dashed border-neutral-400 inline-block"></span>
				待决路线
			</span>
			<span class="inline-flex items-center gap-1.5">
				<span class="w-4 h-[2.5px] bg-accent inline-block"></span>
				路径追踪
			</span>
			<span class="inline-flex items-center gap-1.5">
				<span class="w-1.5 h-1.5 rounded-full bg-accent inline-block"></span>
				LIVE 进行中
			</span>
			<span class="inline-flex items-center gap-1.5 text-amber-700">弃权 W/O</span>
			<span class="inline-flex items-center gap-1.5 text-neutral-400">轮空 BYE</span>
			<span class="ml-auto text-neutral-400 normal-case font-bold hidden sm:inline">
				提示：拖拽画布平移 · Ctrl/⌘ + 滚轮缩放 · 点击队名锁定晋级路线
			</span>
		</div>
	</div>
{/if}
