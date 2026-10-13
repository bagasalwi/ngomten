import { json } from "@sveltejs/kit";
import { db, schema } from "@mokusocial/database";
import { eq, or } from "drizzle-orm";
import { createHmac, timingSafeEqual } from "node:crypto";

const SESSION_SECRET = process.env.SESSION_SECRET || (process.env.NODE_ENV === "production" ? "" : "mokusocial_auth_secret_key_2026_secure");
export const SESSION_COOKIE_NAME = "mokusocial_session";

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  email: string;
  role: string;
  sessionVersion?: number;
}

export interface SessionPayload {
  user: AuthUser;
  exp: number;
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
  if (!SESSION_SECRET) throw new Error("SESSION_SECRET is required in production");
  return createHmac("sha256", SESSION_SECRET).update(data).digest("base64url");
}

export async function rehydrateUser(user: AuthUser | null): Promise<AuthUser | null> {
  if (!user?.id) return null;
  const [record] = await db.select().from(schema.users).where(eq(schema.users.id, user.id)).limit(1);
  if (!record) return null;
  if (record.sessionVersion !== (user.sessionVersion ?? 1)) return null;
  return {
    id: record.id,
    username: record.username || record.email.split("@")[0],
    name: record.name,
    email: record.email,
    role: record.role,
    sessionVersion: record.sessionVersion,
  };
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
  const exp = Math.floor(Date.now() / 1000) + daysValid * 24 * 60 * 60;
  const payload: SessionPayload = { user, exp };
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

export async function validateCredentials(
  usernameInput: string,
  passwordInput: string
): Promise<AuthUser | null> {
  const username = usernameInput.trim();
  const password = passwordInput;

  if (!username || !password) return null;

  try {
    const [user] = await db
      .select()
      .from(schema.users)
      .where(
        or(
          eq(schema.users.username, username),
          eq(schema.users.email, username)
        )
      )
      .limit(1);

    if (!user || !user.passwordHash) {
      return null;
    }

    const isValid = await Bun.password.verify(password, user.passwordHash);
    if (!isValid) return null;

    return {
      id: user.id,
      username: user.username || user.email.split("@")[0],
      name: user.name,
      email: user.email,
      role: user.role,
      sessionVersion: user.sessionVersion,
    };
  } catch (err) {
    console.error("Authentication DB error:", err);
    return null;
  }
}
