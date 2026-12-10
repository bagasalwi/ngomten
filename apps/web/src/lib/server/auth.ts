import { json } from "@sveltejs/kit";
import { db, schema } from "@ngomten/database";
import { and, eq, isNotNull, or, type SQL } from "drizzle-orm";
import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE_NAME = "ngomten_session";

/**
 * The key that signs sessions: SESSION_SECRET only. There is no built-in fallback (a key in the
 * source would let anyone forge a session); without it sessions are neither signed nor accepted,
 * and the web server refuses to start (hooks.server.ts init).
 */
export function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET || "";
  if (!secret.trim()) throw new Error("SESSION_SECRET is not set: sessions cannot be signed or verified. Set it in the environment (a random string of 32+ characters).");
  return secret;
}

/**
 * Whether the visitor reached us over HTTPS: the request URL, or the proxy's X-Forwarded-Proto
 * (nginx/Caddy) or Cloudflare's CF-Visitor. Session and workspace cookies are Secure then.
 */
export function isHttpsRequest(request: Request | undefined, url: URL | undefined): boolean {
  if (url?.protocol === "https:") return true;
  const headers = request?.headers;
  if (!headers) return false;
  if (headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase() === "https") return true;
  return /"scheme"\s*:\s*"https"/i.test(headers.get("cf-visitor") || "");
}

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  email: string;
  role: string;
  sessionVersion?: number;
  /** 0050: signed in with a temporary password from an admin; must choose their own first. */
  mustChangePassword?: boolean;
  /** 0050: two-step verification is on for this account. */
  twoFactor?: boolean;
}

export interface SessionPayload {
  user: AuthUser;
  exp: number;
  /** Issued at (seconds); older sessions have none. */
  iat?: number;
}

function base64UrlEncode(str: string): string {
  return Buffer.from(str)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function base64UrlDecode(str: string): string {
  let base64 = str.replace(/-/g, "+").replace(/_/g, "/");
  while (base64.length % 4) {
    base64 += "=";
  }
  return Buffer.from(base64, "base64").toString("utf-8");
}

function signString(data: string): string {
  return createHmac("sha256", sessionSecret()).update(data).digest("base64url");
}

/** A small signed value ("payload.signature"), e.g. the half-finished sign-in waiting for its code. */
export function signValue(value: unknown): string {
  const encoded = base64UrlEncode(JSON.stringify(value));
  return `${encoded}.${signString(`v:${encoded}`)}`;
}

export function verifySignedValue<T>(token: string | undefined | null): T | null {
  try {
    const [encoded, signature] = String(token || "").split(".");
    if (!encoded || !signature) return null;
    const a = Buffer.from(signature);
    const b = Buffer.from(signString(`v:${encoded}`));
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return JSON.parse(base64UrlDecode(encoded)) as T;
  } catch {
    return null;
  }
}

const userColumns = {
  id: schema.users.id, username: schema.users.username, name: schema.users.name, email: schema.users.email,
  role: schema.users.role, sessionVersion: schema.users.sessionVersion,
};

/** Unknown column/table: the app runs before migration 0050 was applied. */
const missingSchema = (error: any) => /ER_BAD_FIELD_ERROR|ER_NO_SUCH_TABLE|Unknown column|doesn't exist/i.test(`${error?.code ?? ""} ${error?.message ?? ""}`);

/**
 * The account row with its 0050 flags (must change password, two-step on); without 0050 the
 * flags are off. Includes the password hash: it never leaves this module (toAuthUser drops it).
 */
async function loadAccount(where: SQL | undefined) {
  try {
    const [record] = await db.select({ ...userColumns, passwordHash: schema.users.passwordHash, mustChangePassword: schema.users.mustChangePassword, twoFactorSince: schema.userTwoFactor.enabledAt })
      .from(schema.users)
      .leftJoin(schema.userTwoFactor, and(eq(schema.userTwoFactor.userId, schema.users.id), isNotNull(schema.userTwoFactor.enabledAt)))
      .where(where).limit(1);
    return record;
  } catch (error) {
    if (!missingSchema(error)) throw error;
    const [record] = await db.select({ ...userColumns, passwordHash: schema.users.passwordHash }).from(schema.users).where(where).limit(1);
    return record ? { ...record, mustChangePassword: false, twoFactorSince: null as Date | null } : undefined;
  }
}

function toAuthUser(record: { id: string; username: string | null; name: string; email: string; role: string; sessionVersion: number; mustChangePassword?: boolean | number | null; twoFactorSince?: Date | null }): AuthUser {
  return {
    id: record.id,
    username: record.username || record.email.split("@")[0],
    name: record.name,
    email: record.email,
    role: record.role,
    sessionVersion: record.sessionVersion,
    mustChangePassword: Boolean(record.mustChangePassword),
    twoFactor: Boolean(record.twoFactorSince),
  };
}

/** The account as it is now, without a session check (password links, the code step of signing in). */
export async function accountById(userId: string): Promise<AuthUser | null> {
  const record = await loadAccount(eq(schema.users.id, userId));
  return record ? toAuthUser(record) : null;
}

export async function rehydrateUser(user: AuthUser | null): Promise<AuthUser | null> {
  if (!user?.id) return null;
  const record = await loadAccount(eq(schema.users.id, user.id));
  if (!record) return null;
  if (record.sessionVersion !== (user.sessionVersion ?? 1)) return null;
  return toAuthUser(record);
}

export async function requireAdmin(user: AuthUser | null): Promise<AuthUser> {
  const current = await rehydrateUser(user);
  if (!current) throw new Error("UNAUTHORIZED");
  if (current.role !== "admin") throw new Error("FORBIDDEN");
  return current;
}

/** The JSON error shape every admin-only endpoint returns: 403 for a non-admin session, 401 otherwise. */
export function authErrorResponse(error: unknown): Response {
  return error instanceof Error && error.message === "FORBIDDEN"
    ? json({ error: "Forbidden" }, { status: 403 })
    : json({ error: "Unauthorized" }, { status: 401 });
}

/** Admin-only API guard: null when the session is an admin, else the 401/403 response to return. */
export async function adminGuard(locals: unknown): Promise<Response | null> {
  try {
    await requireAdmin((locals as any)?.user || null);
    return null;
  } catch (error) {
    return authErrorResponse(error);
  }
}

export function createSessionToken(user: AuthUser, daysValid = 7): string {
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + daysValid * 24 * 60 * 60;
  // Only what identifies the session: the flags are read fresh on every request.
  const { mustChangePassword: _must, twoFactor: _twoFactor, ...identity } = user;
  const payload: SessionPayload = { user: identity, exp, iat };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signString(encodedPayload);
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): AuthUser | null {
  try {
    if (!token || !token.includes(".")) return null;
    const [encodedPayload, signature] = token.split(".");
    if (!encodedPayload || !signature) return null;

    const expectedSignature = signString(encodedPayload);
    const sigA = Buffer.from(signature);
    const sigB = Buffer.from(expectedSignature);
    if (sigA.length !== sigB.length || !timingSafeEqual(sigA, sigB)) {
      return null;
    }

    const payload: SessionPayload = JSON.parse(base64UrlDecode(encodedPayload));
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp < now) {
      return null;
    }

    return payload.user;
  } catch {
    return null;
  }
}

/** When a (valid) session was issued, in ms; null for sessions made before this was recorded. */
export function sessionIssuedAt(token: string | undefined): number | null {
  if (!token || !verifySessionToken(token)) return null;
  try {
    const payload: SessionPayload = JSON.parse(base64UrlDecode(token.split(".")[0]));
    return typeof payload.iat === "number" ? payload.iat * 1000 : null;
  } catch {
    return null;
  }
}

export async function validateCredentials(
  usernameInput: string,
  passwordInput: string
): Promise<AuthUser | null> {
  const username = usernameInput.trim();
  const password = passwordInput;

  if (!username || !password) return null;

  try {
    const user = await loadAccount(or(eq(schema.users.username, username), eq(schema.users.email, username)));
    if (!user || !user.passwordHash) {
      return null;
    }

    const isValid = await Bun.password.verify(password, user.passwordHash);
    if (!isValid) return null;

    return toAuthUser(user);
  } catch (err) {
    console.error("Authentication DB error:", err);
    return null;
  }
}

/** Whether `password` is this account's current password (the account page asks before changes). */
export async function passwordMatches(userId: string, password: string): Promise<boolean> {
  if (!password) return false;
  const [record] = await db.select({ passwordHash: schema.users.passwordHash }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (!record?.passwordHash) return false;
  return Bun.password.verify(password, record.passwordHash).catch(() => false);
}
