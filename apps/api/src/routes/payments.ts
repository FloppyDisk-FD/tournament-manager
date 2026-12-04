import type { WaffoPancake } from '@waffo/pancake-ts';
import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { payments, registrations, tournaments } from '../db/schema';
import { AppError, requireUuid } from '../middleware/error';
import { authMiddleware, requireAuth } from '../middleware/auth';
import { notify } from '../services/notify';
import { getWaffoClient, createWaffoCheckout, queryWaffoOrder, WaffoConfigError } from '../lib/waffo';
import { idempotencyMiddleware } from '../middleware/idempotency';
import { writeAudit } from '../services/audit';

/** 支付路由（/api/v1/payments） */
export const paymentRoutes = new Hono<{ Variables: { user: any | null; db: Db } }>();
paymentRoutes.use('*', authMiddleware, requireAuth);
paymentRoutes.use('/:id/pay', idempotencyMiddleware);

// 查询订单（本人或系统管理员）
paymentRoutes.get('/:id', async (c) => {
  const id = requireUuid(c.req.param('id'), '订单');
  const user = c.get('user')!;
  const [pay] = await c.get('db').select().from(payments).where(eq(payments.id, id)).limit(1);
  if (!pay) throw new AppError('NOT_FOUND', '订单不存在', 404);
  if (pay.userId !== user.id && user.role !== 'admin') throw new AppError('FORBIDDEN', '无权查看该订单', 403);
  return c.json(pay);
});

// 支付：已配置 Waffo 网关时创建 checkout session 并返回跳转链接；
// 未配置时保持 mock 支付（本地开发）。
paymentRoutes.post('/:id/pay', async (c) => {
  const id = requireUuid(c.req.param('id'), '订单');
  const user = c.get('user')!;
  const db = c.get('db');

  const [pay] = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
  if (!pay) throw new AppError('NOT_FOUND', '订单不存在', 404);
  if (pay.userId !== user.id) throw new AppError('FORBIDDEN', '无权操作该订单', 403);
  if (pay.status !== 'pending') throw new AppError('PAYMENT_STATUS', `订单状态为 ${pay.status}，无法支付`, 400);

  const [reg] = await db.select().from(registrations).where(eq(registrations.id, pay.registrationId)).limit(1);
  if (!reg) throw new AppError('NOT_FOUND', '报名不存在', 404);
  if (reg.status !== 'pending') throw new AppError('REGISTRATION_CLOSED', '报名已处理，订单失效', 400);

  // H5/M2：赛事已开始/取消/结束 → 禁止支付（避免钱卡死）
  const [tournament] = await db.select().from(tournaments).where(eq(tournaments.id, pay.tournamentId)).limit(1);
  if (!tournament) throw new AppError('NOT_FOUND', '赛事不存在', 404);
  if (tournament.status !== 'draft') throw new AppError('TOURNAMENT_CLOSED', '赛事已开始或已关闭，无法支付', 400);

  // ── Waffo 网关：创建 checkout session，前端 window.open 新标签跳转。
  // 仅创建会话，payment 状态保持 pending；支付成功与否由 webhook/sync 决定
  let waffo: WaffoPancake | null;
  try {
    waffo = getWaffoClient();
  } catch (err) {
    if (err instanceof WaffoConfigError) {
      // 生产环境缺网关配置：明确报错，绝不回退 mock 假支付
      throw new AppError('WAFFO_NOT_CONFIGURED', '支付网关未配置，请联系管理员', 503);
    }
    throw err;
  }
  if (waffo) {
    const session = await createWaffoCheckout(waffo, {
      paymentId: pay.id,
      tournamentId: pay.tournamentId,
      amount: Number(pay.amount),
      successUrl: `${c.req.header('origin') ?? ''}/tournaments/${pay.tournamentId}`,
    });
    // 标记 provider 为 waffo（前端靠它触发静默同步）
    await db.update(payments).set({ provider: 'waffo' }).where(eq(payments.id, id));
    return c.json({
      status: 'pending',
      checkoutUrl: session.checkoutUrl,
      sessionId: session.sessionId,
      provider: 'waffo',
    });
  }

  // 仅 mock 提供方（本地开发）在 /pay 直接视为支付成功；waffo 的真实入账必须由
  // webhook/sync 确认，绝不因“创建了 checkout”就返回支付成功
  const [updated] = await db.update(payments).set({
    status: 'paid',
    providerOrderId: `MOCK-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    paidAt: new Date(),
  }).where(eq(payments.id, id)).returning();

  await notify(db, user.id, 'payment', '支付成功',
    `《${reg.teamName}》报名费 ¥${pay.amount} 已支付，等待主办方审核。`, `/tournaments/${pay.tournamentId}`, c.env);

  await writeAudit(db, {
    userId: user.id,
    action: 'payment.paid',
    category: 'payment',
    detail: { paymentId: id, registrationId: pay.registrationId, amount: pay.amount, provider: 'mock' },
    ip: c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
  });

  return c.json(updated);
});

// 同步订单状态：主动向 Waffo 查询支付结果（本地无 webhook 隧道时的兜底）。
  // completed 仅凭网关金额快照（snapshotAmountDetails）核对后才置 paid；快照不可信时
  // 返回 pending + awaitingWebhook（等待异步通知），绝不把“待确认”误报为支付失败。
paymentRoutes.post('/:id/sync', async (c) => {
  const id = requireUuid(c.req.param('id'), '订单');
  const user = c.get('user')!;
  const db = c.get('db');

  const [pay] = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
  if (!pay) throw new AppError('NOT_FOUND', '订单不存在', 404);
  if (pay.userId !== user.id) throw new AppError('FORBIDDEN', '无权操作该订单', 403);
  if (pay.status !== 'pending') return c.json({ status: pay.status, synced: false });

  let waffo: WaffoPancake | null;
  try {
    waffo = getWaffoClient();
  } catch (err) {
    if (err instanceof WaffoConfigError) {
      return c.json({ status: 'error', synced: false, error: 'WAFFO_NOT_CONFIGURED' });
    }
    throw err;
  }
  if (!waffo) return c.json({ status: 'mock', synced: false }); // 仅本地开发（生产缺配置会抛 WaffoConfigError）

  let order: { status: string; orderId: string; currency: string; subtotal: string; total: string } | null = null;
  try {
    order = await queryWaffoOrder(waffo, pay.id);
  } catch (e) {
    // Waffo 查询失败（网络/限流）——保持 pending，前端可重试
    return c.json({ status: 'pending', synced: false, error: 'WAFFO_QUERY_FAILED' });
  }
  if (!order) return c.json({ status: 'pending', synced: false, error: 'ORDER_NOT_FOUND' });

  // 仅明确 completed（且金额/货币与本地一致）才视为成功；
  // canceled/failed/未知状态保持本地状态并返回对应 status + 可理解原因
  if (order.status === 'completed') {
    // 可信校验：金额与货币必须与本地支付单一致（防金额篡改/串单）。
    // 本地 amount 为整数元；Waffo 侧 total/subtotal 为展示字符串（元，如 "10.00"）
    const totalNum = order.total ? Number(order.total) : NaN;
    const subNum = order.subtotal ? Number(order.subtotal) : NaN;
    const orderAmount = Number.isFinite(totalNum) && totalNum > 0 ? totalNum : (Number.isFinite(subNum) && subNum > 0 ? subNum : null);
    const orderCurrency = order.currency || '';
    // 可信校验：金额/货币只采信网关入账快照 snapshotAmountDetails（验签 body 之外的第二来源）。
    // 快照缺失（AmountUnavailable）或货币非 CNY 时，绝不凭“completed”置 paid：
    // 明确返回 pending + 等待异步 webhook 确认，并写审计，避免把“待确认”误报为“支付失败”。
    if (orderAmount === null || orderCurrency !== 'CNY') {
      const missing = orderAmount === null;
      console.warn(
        `[payments] sync 订单 ${id} completed 但网关金额/货币无法核实（amount=${order.total || order.subtotal || '无'} currency=${orderCurrency}），不置 paid，等待 webhook 异步确认`,
      );
      await writeAudit(db, {
        userId: user.id,
        action: 'payment.sync.unverified',
        category: 'payment',
        detail: {
          paymentId: id,
          registrationId: pay.registrationId,
          orderStatus: order.status,
          orderId: order.orderId,
          gatewayCurrency: orderCurrency,
          gatewayAmount: order.total || order.subtotal || null,
          reason: missing ? 'amount-unavailable' : 'currency-mismatch',
          note: 'completed 但金额/货币快照不可信，保留 pending，等待 webhook 异步确认',
        },
        ip: c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      });
      const error = missing ? 'AMOUNT_UNAVAILABLE' : 'AMOUNT_MISMATCH';
      return c.json({ status: 'pending', synced: false, awaitingWebhook: true, error });
    }
    const amountOk = Math.abs(Math.round(orderAmount * 100) - Math.round(Number(pay.amount) * 100)) <= 1; // ±1 分容差（入账核对，整数分比较避免浮点误差）
    const currencyOk = orderCurrency === 'CNY';

    if (!amountOk || !currencyOk) {
      console.warn(
        `[payments] sync 金额/货币不匹配：支付单=${id} 本地=${pay.amount} CNY，Waffo=${order.total || order.subtotal} ${order.currency}`,
      );
      return c.json({ status: 'pending', synced: false, error: 'AMOUNT_MISMATCH' });
    }

    const [updated] = await db.update(payments).set({
      status: 'paid',
      providerOrderId: order.orderId,
      paidAt: new Date(),
    }).where(eq(payments.id, id)).returning();

    await writeAudit(db, {
      userId: user.id,
      action: 'payment.paid',
      category: 'payment',
      detail: { paymentId: id, registrationId: pay.registrationId, amount: pay.amount, provider: 'waffo', orderId: order.orderId, synced: true },
      ip: c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    });

    const [reg] = await db.select().from(registrations).where(eq(registrations.id, pay.registrationId)).limit(1);
    if (reg) {
      await notify(db, user.id, 'payment', '支付成功',
        `《${reg.teamName}》报名费 ¥${pay.amount} 已支付，等待主办方审核。`, `/tournaments/${pay.tournamentId}`, c.env);
    }
    return c.json({ status: 'paid', synced: true, payment: updated });
  }
  // completed 之外（canceled/failed/未知）：保留本地真实状态，明确返回未成功及原因
  return c.json({ status: pay.status, synced: false, orderStatus: order.status, error: 'ORDER_NOT_COMPLETED' });
});

// 取消订单（仅未支付）
paymentRoutes.post('/:id/cancel', async (c) => {
  const id = requireUuid(c.req.param('id'), '订单');
  const user = c.get('user')!;
  const [pay] = await c.get('db').select().from(payments).where(eq(payments.id, id)).limit(1);
  if (!pay) throw new AppError('NOT_FOUND', '订单不存在', 404);
  if (pay.userId !== user.id) throw new AppError('FORBIDDEN', '无权操作该订单', 403);
  if (pay.status !== 'pending') throw new AppError('PAYMENT_STATUS', `订单状态为 ${pay.status}，无法取消`, 400);
  const [updated] = await c.get('db').update(payments).set({ status: 'failed' }).where(eq(payments.id, id)).returning();
  return c.json(updated);
});
