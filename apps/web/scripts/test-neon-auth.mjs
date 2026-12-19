#!/usr/bin/env node
/**
 * Neon Managed Better Auth 冒烟测试（由主代理在真实环境运行）。
 *
 * 用法：
 *   NEON_AUTH_BASE_URL=... TEST_EMAIL=... TEST_PASSWORD=... pnpm --filter @tournament-manager/web test:neon-auth
 *   或：node scripts/test-neon-auth.mjs --email a@b.c --password 'secret' [--name 昵称]
 *
 * 只输出非敏感摘要（success、user id/email/name）。
 * 绝不打印密码、token、cookie、URL、完整错误或完整响应。
 */
import { createAuthClient } from '@neon/auth';
import { BetterAuthVanillaAdapter } from '@neon/auth/vanilla';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

// ---- 读取仓库根 .env.local（若存在），只补充缺失变量，绝不打印内容 ----
function loadRootEnvLocal() {
	const here = dirname(fileURLToPath(import.meta.url));
	const candidates = [
		resolve(here, '../../../.env.local'),
		resolve(process.cwd(), '.env.local'),
	];
	for (const file of candidates) {
		if (!existsSync(file)) continue;
		const text = readFileSync(file, 'utf8');
		for (const line of text.split(/\r?\n/)) {
			const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
			if (!m) continue;
			const [, key, raw] = m;
			if (process.env[key] !== undefined) continue;
			let value = raw.trim();
			if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
				value = value.slice(1, -1);
			}
			process.env[key] = value;
		}
	}
}
loadRootEnvLocal();

// ---- 参数 ----
function arg(name) {
	const i = process.argv.indexOf(`--${name}`);
	return i >= 0 ? process.argv[i + 1] : undefined;
}

const baseUrl = (process.env.NEON_AUTH_BASE_URL || arg('base-url') || '').trim();
const email = (process.env.TEST_EMAIL || arg('email') || '').trim();
const password = process.env.TEST_PASSWORD || arg('password') || '';
const name = (process.env.TEST_NAME || arg('name') || 'Neon Smoke Test').trim();

function fail(reason) {
	console.error(`success: false`);
	console.error(`reason: ${reason}`);
	process.exit(1);
}

if (!baseUrl) fail('缺少 NEON_AUTH_BASE_URL');
if (!email || !password) fail('缺少 TEST_EMAIL / TEST_PASSWORD（或 --email / --password）');
let origin;
try {
	const u = new URL(baseUrl);
	if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad protocol');
	origin = u.origin;
} catch {
	fail('NEON_AUTH_BASE_URL 格式无效');
}

// ---- Node 下模拟浏览器 cookie 罐：捕获 Set-Cookie 并在后续请求回传 ----
// （signUp 后的 getSession 通常命中 SDK 会话缓存；cookie 罐保证冷路径同样可用）
const jar = new Map();
const nativeFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
	const headers = new Headers(init.headers);
	if (jar.size > 0) {
		headers.set('cookie', [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; '));
	}
	const res = await nativeFetch(input, { ...init, headers });
	const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
	for (const cookie of setCookies) {
		const [pair] = cookie.split(';');
		const eq = pair.indexOf('=');
		if (eq <= 0) continue;
		const key = pair.slice(0, eq).trim();
		const value = pair.slice(eq + 1).trim();
		if (/max-age=0|expires=thu, 0?1 jan 1970/i.test(cookie) || value === '') jar.delete(key);
		else jar.set(key, value);
	}
	return res;
};

// Node 的 fetch 不会自动携带 Origin；Better Auth 的注册/登录要求 Origin，
// 或使用绝对 callbackURL。这里通过 adapter 的 fetchOptions 注入 Origin
// （browser 端由浏览器自动发送，无需也无法手动设置）。
const auth = createAuthClient(baseUrl.replace(/\/+$/, ''), {
	adapter: BetterAuthVanillaAdapter({ fetchOptions: { headers: { Origin: origin } } }),
});

try {
	const signUp = await auth.signUp.email({ email, password, name });
	if (signUp?.error) {
		fail(`signUp 失败（status ${signUp.error.status ?? '未知'}）`);
	}

	const session = await auth.getSession();
	const user = session?.data?.user;
	if (!user) {
		fail('signUp 后 getSession 未读到用户');
	}

	console.log('success: true');
	console.log(`user.id: ${user.id}`);
	console.log(`user.email: ${user.email}`);
	console.log(`user.name: ${user.name ?? ''}`);
	process.exit(0);
} catch (err) {
	// 不打印原始错误对象（可能含 URL/响应细节）
	const status = err && typeof err === 'object' && 'status' in err ? err.status : undefined;
	fail(`请求异常（status ${status ?? '未知'}）`);
}