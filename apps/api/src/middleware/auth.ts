import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import jwt from 'jsonwebtoken';
import { jwtDecrypt, EncryptJWT } from 'jose';
import { hkdf } from '@panva/hkdf';
import type { Context, Next } from 'hono';
import { eq } from 'drizzle-orm';
import { AppError } from './error';
import type { Db } from '../db';
import { users, sessions } from '../db/schema';

/**
 * JWT 密钥按需读取：
 * - 本地 dev：process.env.JWT_SECRET（.env 加载）
 * - Workers：index.ts fetch 入口把 env.JWT_SECRET 注入 process.env 后读取
 * - 缺失时抛错（拒绝用 dev 兜底密钥签名，防生产用已知密钥伪造 token）
 */
export function getJWTSecret(): string {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET 未配置：请通过 wrangler secret put JWT_SECRET 或 .env 设置');
  return s;
}

function getAuthJsSecret(): string {
  return process.env.AUTH_SECRET || getJWTSecret();
}
/** Auth.js cookie 名（作为 HKDF salt） */
const AUTHJS_COOKIE = 'authjs.session-token';
const AUTHJS_SECURE_COOKIE = '__Secure-authjs.session-token';

/** 用户信息类型（挂载到 context 变量上） */
export interface AuthUser {
  id: string;
  role: string;
}

/** 变量声明：通过 c.set('user', ...) 挂载 */
type Vars = { user: AuthUser | null; db: Db };

/** 复刻 Auth.js 的密钥派生（hkdf-sha256，salt = cookie 名，A256CBC-HS512 → 64 字节） */
async function deriveAuthJsKey(secret: string, salt: string): Promise<Uint8Array> {
  return await hkdf('sha256', secret, salt, `Auth.js Generated Encryption Key (${salt})`, 64);
}

/** 从 Auth.js JWE token 解密出 payload */
interface AuthJsPayload {
  sub: string;
  role: string;
  ver?: number;
  sessionId?: string;
}
async function decodeAuthJsToken(token: string): Promise<AuthJsPayload | null> {
  try {
    for (const salt of [AUTHJS_COOKIE, AUTHJS_SECURE_COOKIE]) {
      try {
        const key = await deriveAuthJsKey(getAuthJsSecret(), salt);
        const { payload } = await jwtDecrypt(token, key, {
          contentEncryptionAlgorithms: ['A256CBC-HS512', 'A256GCM'],
          keyManagementAlgorithms: ['dir'],
        });
        if (payload?.sub) {
          return {
            sub: String(payload.sub),
            role: String(payload.role ?? 'user'),
            ver: typeof payload.ver === 'number' ? payload.ver : undefined,
            sessionId: typeof payload.sessionId === 'string' ? payload.sessionId : undefined,
          };
        }
      } catch {
        // 该 salt 不匹配则试下一个
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * 解析认证 cookie 并挂载 user 到 context。
 * - 优先解析 Auth.js 的 authjs.session-token（JWE，共享 AUTH_SECRET）
 * - 兼容旧的自研 auth cookie（JWT，含 ver）
 * - 未登录或 token 无效时 user = null（不抛错，路由自行决定是否拦截）
 * - 校验 token 版本 + 封禁状态
 */
export const authMiddleware = async (c: Context<{ Variables: Vars }>, next: Next) => {
  // Auth.js cookie（本地 http 为 authjs.session-token；生产 https 前缀 __Secure-）
  const authJsToken = getCookie(c, 'authjs.session-token') ?? getCookie(c, '__Secure-authjs.session-token');
  if (authJsToken) {
    const payload = await decodeAuthJsToken(authJsToken);
    if (payload?.sub) {
      const [dbUser] = await c.get('db').select({
        tokenVersion: users.tokenVersion,
        banned: users.banned,
        role: users.role,
      }).from(users).where(eq(users.id, payload.sub)).limit(1);
      // 每次请求校验：用户存在、未封禁、tokenVersion 匹配（旧 token/改密/吊销后即失效）
      if (dbUser && !dbUser.banned && (payload.ver ?? 1) === dbUser.tokenVersion) {
        // 有 sessionId 时校验会话行是否仍存在/已删除；无 sessionId（旧 cookie）不伪造关联，仅靠 tokenVersion
        let sessionAlive = true;
        if (payload.sessionId) {
          const [sess] = await c.get('db').select({ id: sessions.id })
            .from(sessions)
            .where(eq(sessions.id, payload.sessionId))
            .limit(1);
          sessionAlive = !!sess;
        }
        if (sessionAlive) {
          // 角色以数据库当前值为准（管理员改角色立刻生效，旧 token 不带旧权限）
          c.set('user', { id: payload.sub, role: dbUser.role });
          await next();
          return;
        }
      }
    }
    c.set('user', null);
    await next();
    return;
  }

  // 旧自研 cookie 兼容
  const token = getCookie(c, 'auth');
  if (!token) {
    c.set('user', null);
    await next();
    return;
  }
  try {
    const payload = jwt.verify(token, getJWTSecret()) as { sub: string; role: string; ver?: number };
    const [dbUser] = await c.get('db').select({
      tokenVersion: users.tokenVersion,
      banned: users.banned,
      role: users.role,
    }).from(users).where(eq(users.id, payload.sub)).limit(1);
    if (!dbUser || dbUser.banned || (payload.ver ?? 1) !== dbUser.tokenVersion) {
      c.set('user', null);
      await next();
      return;
    }
    c.set('user', { id: payload.sub, role: dbUser.role });
  } catch {
    c.set('user', null);
  }
  await next();
};

/** 需要登录 */
export const requireAuth = async (c: Context<{ Variables: Vars }>, next: Next) => {
  const user = c.get('user');
  if (!user) {
    throw new AppError('UNAUTHORIZED', '请先登录', 401);
  }
  await next();
};

/** 需要管理员权限 */
export const requireAdmin = async (c: Context<{ Variables: Vars }>, next: Next) => {
  const user = c.get('user');
  if (!user) {
    throw new AppError('UNAUTHORIZED', '请先登录', 401);
  }
  if (user.role !== 'admin') {
    throw new AppError('FORBIDDEN', '需要管理员权限', 403);
  }
  await next();
};

/** 签发 JWT 并写入 httpOnly cookie（ver = token 版本，用于会话管理） */
export function issueAuthCookie(c: Context, userId: string, role: string, tokenVersion: number = 1) {
  const token = jwt.sign({ sub: userId, role, ver: tokenVersion }, getJWTSecret(), { expiresIn: '7d' });
  const isProd = process.env.NODE_ENV === 'production' || !!process.env.CF_PAGES;
  setCookie(c, 'auth', token, {
    httpOnly: true,
    secure: isProd, // 生产（HTTPS）强制 secure；本地 HTTP 开发不设，否则 cookie 不生效
    sameSite: 'Lax',
    maxAge: 7 * 24 * 3600,
    path: '/',
  });
}

/**
 * 按 Auth.js 格式重签 cookie（与 @auth/core JWE 编码一致），用于 tokenVersion 提升后
 * 立即更新当前 Auth.js session，避免其因 ver 不匹配被 API 拒绝。
 * 无 AUTH_SECRET 时跳过（AUTH_SECRET 缺省回退到 JWT_SECRET 仍可解密，故仅当两者都缺失才跳过）。
 */
export async function reissueAuthJsCookie(c: Context, userId: string, role: string, tokenVersion: number, sessionId?: string, name?: string) {
  const secret = process.env.AUTH_SECRET || getJWTSecret();
  if (!secret) return;
  const isProd = process.env.NODE_ENV === 'production' || !!process.env.CF_PAGES;
  const name2 = isProd ? AUTHJS_SECURE_COOKIE : AUTHJS_COOKIE;
  const salt = name2;
  const key = await deriveAuthJsKey(secret, salt);
  const now = Math.floor(Date.now() / 1000);
  const payload: Record<string, unknown> = { sub: userId, role, ver: tokenVersion };
  if (sessionId) payload.sessionId = sessionId;
  if (name) payload.name = name;
  const token = await new EncryptJWT(payload)
    .setProtectedHeader({ alg: 'dir', enc: 'A256CBC-HS512' })
    .setIssuedAt(now)
    .setExpirationTime(now + 30 * 24 * 3600)
    .setJti(crypto.randomUUID())
    .encrypt(key);
  setCookie(c, name2, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'Lax',
    maxAge: 30 * 24 * 3600,
    path: '/',
  });
}

/** 清除认证 cookie */
export function clearAuthCookie(c: Context) {
  deleteCookie(c, 'auth', { path: '/' });
}
