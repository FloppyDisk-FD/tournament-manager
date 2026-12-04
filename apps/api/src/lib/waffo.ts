import { WaffoPancake, TaxCategory } from '@waffo/pancake-ts';

/** 生产环境判定（与 auth.ts 的 cookie 安全逻辑保持一致） */
function isProd(): boolean {
	return process.env.NODE_ENV === 'production' || !!process.env.CF_PAGES;
}

/** Waffo 网关配置缺失/非法（生产环境禁止回退 mock 时抛出） */
export class WaffoConfigError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'WaffoConfigError';
	}
}

/**
 * Waffo Pancake 网关客户端工厂与懒初始化。
 *
 * 集成只需要两个必需环境变量（见 docs.waffo.ai SKILL.md）：
 *   - WAFFO_MERCHANT_ID    商户 ID（Dashboard → API & Development 顶部，非 storeId）
 *   - WAFFO_PRIVATE_KEY    RSA 私钥（Dashboard → API & Development → API Keys）
 *
 * 可选（运行时自动创建后可固化）：
 *   - WAFFO_STORE_ID       Store 短 ID（STO_…，未配置时用 SDK 自动创建）
 *   - WAFFO_PRODUCT_ID     一次性商品 ID（PROD_…，未配置时自动创建）
 *
 * webhook 验签环境（routes/waffo.ts）：
 *   - WAFFO_ENVIRONMENT    test | prod。开发默认 test（可不设置）；生产必须显式设置，
 *                          缺失/非法时抛 WaffoConfigError，禁止用默认值/自动探测在生产验签。
 *
 * - 开发环境：未配置返回 null，支付端点回退 mock 支付（仅本地模拟流程）。
 * - 生产环境：未配置直接抛 WaffoConfigError —— 禁止静默回退 mock，避免假支付。
 */
export function getWaffoClient(): WaffoPancake | null {
	const merchantId = process.env.WAFFO_MERCHANT_ID;
	const privateKey = process.env.WAFFO_PRIVATE_KEY;
	if (merchantId && privateKey) return new WaffoPancake({ merchantId, privateKey });
	if (isProd()) {
		throw new WaffoConfigError('生产环境缺少 Waffo 网关配置（WAFFO_MERCHANT_ID / WAFFO_PRIVATE_KEY），禁止回退 mock 支付');
	}
	return null;
}

/** 是否已配置 Waffo 网关（决定 /pay 走真实网关还是 mock）；生产环境缺配置抛错，避免被误判为“可走 mock” */
export function waffoConfigured(): boolean {
	const configured = Boolean(process.env.WAFFO_MERCHANT_ID && process.env.WAFFO_PRIVATE_KEY);
	if (!configured && isProd()) {
		throw new WaffoConfigError('生产环境缺少 Waffo 网关配置（WAFFO_MERCHANT_ID / WAFFO_PRIVATE_KEY）');
	}
	return configured;
}

/** Webhook 验签环境（与 SDK 的 Environment 枚举一致：test | prod）。 */
export type WaffoEnvironment = 'test' | 'prod';

/**
 * 解析 webhook 验签环境：
 * - 显式设置 WAFFO_ENVIRONMENT=test|prod 时直接采用；
 * - 开发环境未设置时默认 test（与脚本注册的 test 模式 webhook 一致）；
 * - 生产环境未设置/非法时抛 WaffoConfigError —— 生产必须显式选择环境，
 *   禁止 SDK 自动探测（prod 优先、可回退 test）导致测试公钥在生产放行。
 * env 参数用于 Workers 绑定（c.env）；缺失时回退 process.env（Bun/Node）。
 */
export function waffoEnvironment(env?: { WAFFO_ENVIRONMENT?: string }): WaffoEnvironment {
	const raw = env?.WAFFO_ENVIRONMENT ?? process.env.WAFFO_ENVIRONMENT;
	if (raw === 'test' || raw === 'prod') return raw;
	if (isProd()) {
		throw new WaffoConfigError('生产环境必须显式设置 WAFFO_ENVIRONMENT=test|prod，禁止用默认值验签');
	}
	return 'test';
}

let cachedSetup: { storeId: string; productId: string } | null = null;

/**
 * 确保 store 与一次性商品存在（进程内缓存）。
 * 优先读 env；缺失时用 SDK 在测试环境自动创建。
 */
export async function ensureWaffoSetup(client: WaffoPancake): Promise<{ storeId: string; productId: string }> {
	if (cachedSetup) return cachedSetup;

	const storeId = process.env.WAFFO_STORE_ID;
	const productId = process.env.WAFFO_PRODUCT_ID;
	if (storeId && productId) {
		cachedSetup = { storeId, productId };
		return cachedSetup;
	}

	let sid = storeId;
	if (!sid) {
		const { store } = await client.stores.create({ name: 'Tournament Manager' });
		sid = store.id;
	}

	let pid = productId;
	if (!pid) {
		// 默认价 0.01 只是占位：checkout 时用 priceSnapshot 覆盖真实金额
		const { product } = await client.onetimeProducts.create({
			storeId: sid,
			name: 'Tournament Registration Fee',
			prices: { CNY: { amount: '0.01', taxCategory: TaxCategory.DigitalGoods } },
		});
		pid = product.id;
	}

	cachedSetup = { storeId: sid, productId: pid };
	console.log(`[waffo] setup ready — store=${sid} product=${pid}（可固化到 WAFFO_STORE_ID / WAFFO_PRODUCT_ID）`);
	return cachedSetup;
}

/** 以当前支付单创建 checkout session，返回跳转链接。amount 为元。 */
export async function createWaffoCheckout(client: WaffoPancake, params: {
	paymentId: string;
	tournamentId: string;
	amount: number;
	successUrl?: string;
}): Promise<{ sessionId: string; checkoutUrl: string; expiresAt: string }> {
	const { productId } = await ensureWaffoSetup(client);
	const session = await client.checkout.anonymous.create({
		productId,
		currency: 'CNY',
		priceSnapshot: {
			amount: params.amount.toFixed(2),
			taxCategory: TaxCategory.DigitalGoods,
		},
		orderMerchantExternalId: `pay-${params.paymentId}`,
		metadata: { paymentId: params.paymentId, tournamentId: params.tournamentId },
		...(params.successUrl ? { successUrl: params.successUrl } : {}),
	});
	return session;
}

/**
 * 主动查询 Waffo 订单状态（按 orderMerchantExternalId = `pay-{paymentId}`）。
 * 用于本地开发没有 webhook 隧道、或 webhook 回调丢失时兜底同步订单状态。
 * 返回 null 表示订单不存在（可能尚未创建或查询失败）。
 */
export async function queryWaffoOrder(client: WaffoPancake, paymentId: string): Promise<{
	status: string;
	orderId: string;
	currency: string;
	subtotal: string;
	total: string;
} | null> {
	const result = await client.graphql.query<{
		payments: Array<{
			id: string;
			orderId: string | null;
			status: string;
			orderMerchantExternalId: string | null;
			snapshotAmountDetails: {
				currency: string;
				subtotal: string;
				taxAmount: string;
				total: string;
			} | null;
			onetimeOrder: { id: string; status: string } | null;
		}>;
	}>({
		query: `query ($ref: String!) {
			payments(filter: { orderMerchantExternalId: { eq: $ref } }) {
				id orderId status orderMerchantExternalId
				snapshotAmountDetails { currency subtotal taxAmount total }
				onetimeOrder { id status }
			}
		}`,
		variables: { ref: `pay-${paymentId}` },
	});
	const pmt = (result.data?.payments ?? []).find((p) => p.orderMerchantExternalId === `pay-${paymentId}`) ?? null;
	if (!pmt) return null;

	// 优先匹配订单状态（completed/canceled 是 Order 状态语义），
	// 仅当 order 子对象缺失时降级用 payment.status（succeeded/failed/canceled）。
	// sync 端以 order.status === 'completed' 判断入账，此处语义必须与之一致。
	const status = pmt.onetimeOrder?.status || pmt.status || '';
	const orderId = pmt.onetimeOrder?.id ?? pmt.orderId ?? '';
	const snapshot = pmt.snapshotAmountDetails;
	return {
		status,
		orderId,
		currency: snapshot?.currency ?? '',
		subtotal: snapshot?.subtotal ?? '',
		total: snapshot?.total ?? '',
	};
}
