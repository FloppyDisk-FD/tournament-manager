import { eq } from 'drizzle-orm';
import type { Db } from '../db';
import { payments, registrations } from '../db/schema';
import { notify } from './notify';

/**
 * 退款结果。
 * - ok=false + error 时：未退款（未标记 refunded、未发“已原路退回”通知），调用方需按 error 人工处理。
 * - ok=false + status="not_eligible" 时：订单不存在或非 paid，属正常“无事可做”，调用方照旧忽略。
 */
export type RefundResult =
  | { ok: true }
  | { ok: false; status: 'not_eligible' }
  | { ok: false; status: 'pending_refund'; error: string; reason?: string };

/**
 * 退款：将已支付订单标记为 refunded。
 * - mock provider：直接置 refunded（本地模拟流程，退款视为完成）
 * - waffo provider：本仓库未接入真实退款 API（SDK 仅有 customer 退款工单、且退款工单不保证直接到账）。
 *   不标记 refunded、不发送“已原路退回”通知，返回 ok=false + status=pending_refund + error，
 *   由调用方记录并转人工处理；后续接入 webhook 回调（refund.succeeded）后再置 refunded。
 */
export async function refundPayment(
  db: Db,
  paymentId: string,
  opts: { reason?: string; notifyUser?: boolean; env?: any } = {},
): Promise<RefundResult> {
  const [pay] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  if (!pay || pay.status !== 'paid') return { ok: false, status: 'not_eligible' };

  if (pay.provider !== 'mock') {
    // 真实网关（waffo）：无退款 API 能力 → 保持 paid，绝不标记 refunded，绝不谎报“已原路退回”
    const error = `订单 ${paymentId} 来自真实网关（${pay.provider}），退款未执行，待人工处理`;
    console.warn(`[refund] ${error}${opts.reason ? `（原因：${opts.reason}）` : ''}`);
    return {
      ok: false,
      status: 'pending_refund',
      error,
      reason: opts.reason,
    };
  }

  await db.update(payments)
    .set({ status: 'refunded', refundedAt: new Date() })
    .where(eq(payments.id, paymentId));

  if (opts.notifyUser !== false) {
    const [reg] = await db.select().from(registrations).where(eq(registrations.id, pay.registrationId)).limit(1);
    const teamName = reg?.teamName ?? '';
    const reason = opts.reason ? `（${opts.reason}）` : '';
    await notify(db, pay.userId, 'refund', '报名费已退款',
      `《${teamName}》报名费 ¥${pay.amount} 已原路退回${reason}。`, undefined, opts.env);
  }
  return { ok: true };
}

/** 按报名记录退款其已支付订单（不存在或未支付时返回 not_eligible） */
export async function refundRegistrationPayment(db: Db, registrationId: string, opts: { reason?: string; notifyUser?: boolean; env?: any } = {}): Promise<RefundResult> {
  const [pay] = await db.select().from(payments).where(eq(payments.registrationId, registrationId)).limit(1);
  if (!pay) return { ok: false, status: 'not_eligible' };
  return refundPayment(db, pay.id, opts);
}
