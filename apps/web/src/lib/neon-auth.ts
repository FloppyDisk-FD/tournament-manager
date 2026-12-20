import { createAuthClient, type VanillaBetterAuthClient } from '@neon/auth';
import { BetterAuthVanillaAdapter } from '@neon/auth/vanilla';
import { browser } from '$app/environment';

/**
 * Neon Managed Better Auth 客户端入口。
 *
 * - 浏览器：`VITE_NEON_AUTH_BASE_URL`（构建时由 Vite 注入）
 * - Node（脚本/SSR）：显式传入 URL，否则读 `NEON_AUTH_BASE_URL`
 *
 * 真实地址只从环境读取，绝不打印、不写入源码。
 * 不使用 `getJWTToken()`（非公开 API）；取 JWT 走 `.token()`。
 */
/**
 * Neon Managed Auth 的 JWT 端点：运行时暴露 `token()`，但 `@neon/auth` 的公开
 * 客户端类型未声明该方法（JWT 端点属服务端插件）。在此显式补齐类型。
 */
interface NeonTokenResult {
	data: { token?: string; session?: { token?: string } } | null;
	error: unknown;
}
export interface NeonAuthClient extends VanillaBetterAuthClient {
	token(): Promise<NeonTokenResult>;
	emailOtp: {
		sendVerificationOtp(input: { email: string; type: 'sign-in' | 'email-verification' | 'forget-password' | 'change-email' }): Promise<{ data: unknown; error: unknown }>;
		resetPassword(input: { email: string; otp: string; password: string }): Promise<{ data: unknown; error: unknown }>;
	};
}

let cached: NeonAuthClient | null = null;

function envUrl(): string | undefined {
	if (browser) {
		return import.meta.env.VITE_NEON_AUTH_BASE_URL as string | undefined;
	}
	return typeof process !== 'undefined' ? process.env.NEON_AUTH_BASE_URL : undefined;
}

/** 校验并返回 Neon Auth 地址（去掉末尾斜杠）；缺失/格式非法时抛错（不包含敏感信息） */
export function resolveNeonAuthUrl(explicit?: string): string {
	const raw = (explicit ?? envUrl() ?? '').trim();
	if (!raw) {
		throw new Error('缺少 Neon Auth 地址：请设置 VITE_NEON_AUTH_BASE_URL（浏览器）或 NEON_AUTH_BASE_URL');
	}
	let parsed: URL;
	try {
		parsed = new URL(raw);
	} catch {
		throw new Error('Neon Auth 地址格式无效');
	}
	if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
		throw new Error('Neon Auth 地址格式无效');
	}
	return raw.replace(/\/+$/, '');
}

/** 创建（并缓存）Neon Auth 客户端。传入 explicitUrl 时不覆写缓存实例。 */
export function getNeonAuth(explicitUrl?: string): NeonAuthClient {
	if (cached && !explicitUrl) return cached;
	const client = createAuthClient(resolveNeonAuthUrl(explicitUrl), { adapter: BetterAuthVanillaAdapter() }) as NeonAuthClient;
	if (!explicitUrl) cached = client;
	return client;
}

/** 形如 JWT（三段点分）才视为可用令牌，避免把会话令牌误当 JWT 发出 */
function isJwt(value: unknown): value is string {
	return typeof value === 'string' && value.length > 20 && value.split('.').length === 3;
}

function pickToken(value: unknown): string | null {
	if (!value || typeof value !== 'object') return null;
	const record = value as { token?: unknown; session?: { token?: unknown } };
	if (isJwt(record.token)) return record.token;
	if (record.session && isJwt(record.session.token)) return record.session.token;
	return null;
}

/**
 * 当前登录用户的 Neon JWT（EdDSA，15 分钟过期）。无会话返回 null。
 * 不持久化（内存缓存由 @neon/auth 会话缓存管理），每次从 Neon 会话获取。
 * 未登录时 5 秒内不再重试，避免匿名访问公开页时反复请求 Neon。
 */
let noSessionUntil = 0;

/** 注册/登录后清除无会话负缓存，确保立刻可换取最新 JWT */
export function resetAuthTokenCache(): void {
	noSessionUntil = 0;
}

export async function getAuthToken(): Promise<string | null> {
	if (!browser) return null;
	if (Date.now() < noSessionUntil) return null;
	try {
		const auth = getNeonAuth();
		// 先检查会话：未登录时不要直接调 token()，避免匿名访问产生 401 噪音
		const session = await auth.getSession();
		if (!session?.data?.user) {
			noSessionUntil = Date.now() + 5_000;
			return null;
		}
		const fromSession = pickToken(session.data);
		if (fromSession) {
			noSessionUntil = 0;
			return fromSession;
		}
		const res = await auth.token();
		const fromToken = pickToken(res?.data);
		if (fromToken) {
			noSessionUntil = 0;
			return fromToken;
		}
		noSessionUntil = Date.now() + 5_000;
		return null;
	} catch {
		noSessionUntil = Date.now() + 5_000;
		return null;
	}
}