import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import type { WebhookEvent, WebhookEventData, WaffoPancake } from '@waffo/pancake-ts';
import type { Db } from '../db';
import { payments, registrations, tournaments } from '../db/schema';
import { getWaffoClient, waffoEnvironment, WaffoConfigError } from '../lib/waffo';
import { notify } from '../services/notify';

/**
 * Waffo Pancake webhook（/api/v1/webhooks/waffo）
 *
 * 用 SDK 验证 X-Waffo-Signature（RSA-SHA256，raw body + 时间戳防重放），
 * 处理 order.completed → 将本地支付单置为 paid 并通知用户。
 * 未配置网关时返回 503（不处理，等待配置）。
 */
export const waffoWebhookRoutes = new Hono<{ Variables: { db: Db } }>();

waffoWebhookRoutes.post('/waffo', async (c) => {
	const db = c.get('db');
	let client: WaffoPancake | null;
	try {
		client = getWaffoClient();
	} catch (err) {
		if (err instanceof WaffoConfigError) {
			return c.json({ ok: false, error: 'WAFFO_NOT_CONFIGURED' }, 503);
		}
		throw err;
	}
	if (!client) {
		return c.json({ ok: false, error: 'WAFFO_NOT_CONFIGURED' }, 503);
	}

	const rawBody = await c.req.text();
	const signature = c.req.header('x-waffo-signature');
	if (!signature) {
		return c.json({ ok: false, error: 'MISSING_SIGNATURE' }, 401);
	}

	// 验签环境：显式 WAFFO_ENVIRONMENT（生产必填）；开发默认 test（SDK 自动探测可回退 test，
	// 生产不能依赖该回退）。production 缺失/非法时返回 503，禁止用默认值验签
	let environment: 'test' | 'prod';
	try {
		environment = waffoEnvironment(c.env as { WAFFO_ENVIRONMENT?: string } | undefined);
	} catch (err) {
		if (err instanceof WaffoConfigError) {
			return c.json({ ok: false, error: 'WAFFO_NOT_CONFIGURED' }, 503);
		}
		throw err;
	}

	let event: WebhookEvent<WebhookEventData>;
	try {
		event = client.webhooks.verify<WebhookEventData>(rawBody, signature, { environment });
	} catch (err) {
		console.error('[waffo] webhook 验签失败:', (err as Error).message);
		return c.json({ ok: false, error: 'INVALID_SIGNATURE' }, 401);
	}

	// 幂等：同 delivery id 或同订单重复事件直接 ack
	const eventType = event.eventType;

	if (eventType === 'order.completed') {
		const data = event.data;
		// 关联本地支付单：优先 orderMerchantExternalId（pay-<uuid>），其次 metadata.paymentId
		const external = data.orderMerchantExternalId ?? '';
		const metaPaymentId = data.orderMetadata?.paymentId ?? '';
		const paymentId = external.startsWith('pay-') ? external.slice(4) : metaPaymentId;

		if (!paymentId) {
			console.warn('[waffo] order.completed 缺少本地支付单关联:', JSON.stringify(data));
			return c.json({ ok: true, error: 'NO_PAYMENT_REF' }); // ack，避免重试风暴
		}

		const [pay] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
		if (!pay) {
			console.warn('[waffo] 本地支付单不存在:', paymentId);
			return c.json({ ok: true, error: 'PAYMENT_NOT_FOUND' });
		}

		// ── 可信校验：金额与货币必须与本地支付单一致（body 已验签，防止金额篡改/串单）──
		// 本地 amount 为整数元；Waffo 侧 amount 为展示字符串（元，如 "10.00"）。
		// 以分（×100 取整）比较，允许 ±1 分容差，避免浮点误差误拒（100.01-100 = 0.010000000000005）
		const eventAmount = Number(data.amount);
		const eventCurrency = data.currency ?? '';
		if (!Number.isFinite(eventAmount) || eventAmount <= 0) {
			return c.json({ ok: true, error: 'INVALID_EVENT_AMOUNT' });
		}
		const mismatch =
			Math.abs(Math.round(eventAmount * 100) - Math.round(Number(pay.amount) * 100)) > 1 ||
			eventCurrency !== 'CNY';
		if (mismatch) {
			console.warn(
				`[waffo] order.completed 金额/货币不匹配：支付单=${paymentId} 本地=${pay.amount} CNY，事件=${eventAmount} ${eventCurrency}`,
			);
			// 保留真实状态（不置 paid），转人工核账；ack 避免重试风暴
			return c.json({ ok: true, error: 'AMOUNT_MISMATCH' });
		}

		if (pay.status !== 'paid') {
			// M2：赛事已取消/结束 → 拒绝入账（用户不该为已关闭赛事付钱）。
			// 进入此分支时本地状态必为 pending/failed/refunded（paid 已在上方幂等跳过）：
			// 不置 paid，保持本地真实状态，转人工核账；款项若已在网关侧收取，需人工发起退款
			const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, pay.tournamentId)).limit(1);
			if (!tournament || tournament.status !== 'draft') {
				console.warn(`[waffo] order.completed 但赛事已关闭，支付单 ${paymentId} 未入账（本地 ${pay.status}），转人工处理`);
				return c.json({ ok: true, error: 'TOURNAMENT_CLOSED_NO_CREDIT' });
			}
			await db.update(payments).set({
				status: 'paid',
				provider: 'waffo',
				providerOrderId: data.paymentId ?? event.eventId,
				paidAt: new Date(),
			}).where(eq(payments.id, paymentId));
			console.log(`[waffo] order.completed → 支付单 ${paymentId} 已标记 paid`);

			// 仅在此处（pending → paid 成功入账）发送“支付成功”通知；
			// 重复的已完成事件（幂等重试）不再重复通知用户
			const [reg] = await db.select().from(registrations).where(eq(registrations.id, pay.registrationId)).limit(1);
			if (reg) {
				await notify(db, pay.userId, 'payment', '支付成功',
					`《${reg.teamName}》报名费 ¥${pay.amount} 已支付，等待主办方审核。`,
					`/tournaments/${pay.tournamentId}`, c.env);
			}
		}
	}

	// 其他事件（order.failed 等）先记录，不改变本地状态
	return c.json({ ok: true });
});
