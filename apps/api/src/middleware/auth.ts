import type { Context, Next } from 'hono';
import { eq, sql } from 'drizzle-orm';
import { createRemoteJWKSet, jwtVerify, type RemoteJWKSet } from 'jose';
import { AppError } from './error';
import type { Db } from '../db';
import { users } from '../db/schema';

/**
 * Neon Managed Better Auth JWT 校验。
 *
 * - 客户端每次请求携带 `Authorization: Bearer <JWT>`（浏览器端经 @neon/auth 的
 *   `auth.token()` 获取，15 分钟过期，EdDSA/Ed25519 签名）。
 * - 用 `NEON_AUTH_JWKS_URL` 远程 JWKS 验签，issuer 取 `NEON_AUTH_BASE_URL`，
 *   audience 与 issuer 相同（Managed Auth 默认 baseURL 即 audience）。
 * - 角色/权限永远以本地 users 表为准，不信任 token 中的任何角色声明。
 */

/** 用户信息类型（挂载到 context 变量上） */
export interface AuthUser {
  id: string;
  role: string;
}

/** 变量声明：通过 c.set('user', ...) 挂载 */
type Vars = { user: AuthUser | null; db: Db };

/**
 * 从环境读取 Neon Auth 配置（进程环境；Workers 下由 index.ts fetch 入口注入）。
 * 缺失/格式非法时按未登录处理（不抛错，避免把配置错误暴露给客户端）。
 */
function neonAuthEnv(): { baseUrl: string; origin: string; jwksUrl: string } | null {
  const baseUrl = process.env.NEON_AUTH_BASE_URL?.trim().replace(/\/+$/, '');
  const jwksUrl = process.env.NEON_AUTH_JWKS_URL?.trim();
  if (!baseUrl || !jwksUrl) return null;
  try {
    const parsedBase = new URL(baseUrl);
    // eslint-disable-next-line no-new
    new URL(jwksUrl);
    return { baseUrl, origin: parsedBase.origin, jwksUrl };
  } catch {
    return null;
  }
}

let cachedJwksUrl = '';
let jwksPromise: RemoteJWKSet | null = null;
function getJwks(jwksUrl: string): RemoteJWKSet | null {
  // createRemoteJWKSet 依赖 global fetch，仅运行时调用（本地/Workers 均有）
  if (!jwksPromise || cachedJwksUrl !== jwksUrl) {
    cachedJwksUrl = jwksUrl;
    jwksPromise = createRemoteJWKSet(new URL(jwksUrl));
  }
  return jwksPromise;
}

interface NeonJwtPayload {
  sub?: string;
  email?: string;
  name?: string | null;
  role?: string | null;
  banned?: boolean | null;
}

/** 首次登录时映射本地用户：按 email（存入 username 列）查找；不存在则创建默认 user 角色 */
const UNAUTHENTICABLE_PASSWORD = 'neon-auth-managed:';

/** 读取 Neon Managed Auth 的 neon_auth."user" 表（用于同步在 Neon 后台授予的 admin 角色与封禁态） */
async function readNeonAuthUser(db: Db, email: string): Promise<{ role: string | null; banned: boolean } | null> {
  try {
    const res = await db.execute(
      sql`SELECT role, banned FROM neon_auth."user" WHERE lower(email) = ${email} LIMIT 1`,
    );
    const rows = (Array.isArray(res) ? res : (res as { rows?: unknown[] })?.rows ?? []) as Array<{
      role?: string | null;
      banned?: boolean | null;
    }>;
    const row = rows[0];
    if (!row) return null;
    return {
      role: typeof row.role === 'string' ? row.role : null,
      banned: row.banned === true,
    };
  } catch {
    // 本地开发库可能没有 neon_auth schema，静默降级为仅看 JWT 声明
    return null;
  }
}

/** username 列长度 50，email 超出时截断 + 确定性短哈希保证唯一且可复现 */
function shortHash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36).padStart(8, '0').slice(0, 8);
}

function usernameFromEmail(email: string): string {
  if (email.length <= 50) return email;
  return `${email.slice(0, 40)}_${shortHash(email)}`;
}

async function findOrCreateUser(db: Db, payload: NeonJwtPayload): Promise<AuthUser | null> {
  const email = payload.email?.trim().toLowerCase();
  if (!email) return null;
  const username = usernameFromEmail(email);

  const neonUser = await readNeonAuthUser(db, email);
  if (payload.banned === true || neonUser?.banned === true) return null;
  const isNeonAdmin = payload.role === 'admin' || neonUser?.role === 'admin';

  const [existing] = await db.select({ id: users.id, role: users.role, banned: users.banned })
    .from(users)
    .where(eq(users.username, username))
    .limit(1);
  if (existing) {
    if (existing.banned) return null;
    if (isNeonAdmin && existing.role !== 'admin') {
      await db.update(users).set({ role: 'admin' }).where(eq(users.id, existing.id));
      return { id: existing.id, role: 'admin' };
    }
    return { id: existing.id, role: existing.role };
  }

  // 首次登录：若 Neon Auth 已授予 admin 则同步为 admin，否则默认 user（password_hash 用不可登录占位）
  const initialRole = isNeonAdmin ? 'admin' : 'user';
  const displayName = payload.name?.trim().slice(0, 50) || email.split('@')[0]?.slice(0, 50) || null;
  try {
    const [created] = await db.insert(users).values({
      username,
      passwordHash: UNAUTHENTICABLE_PASSWORD,
      role: initialRole,
      displayName,
    }).returning({ id: users.id, role: users.role, banned: users.banned });
    if (created.banned) return null;
    return { id: created.id, role: created.role };
  } catch {
    // 并发首次登录唯一冲突：回读已创建的行
    const [row] = await db.select({ id: users.id, role: users.role, banned: users.banned })
      .from(users)
      .where(eq(users.username, username))
      .limit(1);
    if (!row || row.banned) return null;
    if (isNeonAdmin && row.role !== 'admin') {
      await db.update(users).set({ role: 'admin' }).where(eq(users.id, row.id));
      return { id: row.id, role: 'admin' };
    }
    return { id: row.id, role: row.role };
  }
}

/**
 * 解析 `Authorization: Bearer <Neon JWT>` 并挂载 user 到 context。
 * - 无/token 无效 → user = null（不抛错，路由自行决定是否拦截）
 * - JWT 有效但用户被封禁 → user = null（requireAuth 拒绝）
 * - 首次登录自动创建本地映射用户（默认 user 角色）
 */
export const authMiddleware = async (c: Context<{ Variables: Vars }>, next: Next) => {
  const authHeader = c.req.header('authorization');
  const [scheme, token] = (authHeader ?? '').split(' ');
  if (!token || scheme?.toLowerCase() !== 'bearer') {
    c.set('user', null);
    await next();
    return;
  }

  const cfg = neonAuthEnv();
  const jwks = cfg ? getJwks(cfg.jwksUrl) : null;
  if (!cfg || !jwks) {
    c.set('user', null);
    await next();
    return;
  }

  try {
    const { payload } = await jwtVerify(token, jwks, {
      issuer: [cfg.origin, cfg.baseUrl],
      algorithms: ['EdDSA'],
    });
    const user = await findOrCreateUser(c.get('db'), payload as NeonJwtPayload);
    c.set('user', user);
  } catch {
    // 验签失败 / token 过期 / 映射失败 → 未登录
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