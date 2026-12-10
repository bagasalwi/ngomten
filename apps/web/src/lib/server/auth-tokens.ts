import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "@ngomten/database";

/**
 * One-time links sent by email (0050 auth_tokens): "reset" for Lupa password (30 minutes) and
 * "invite" for a new member's Buat password (7 days). The link carries a random 32-byte token;
 * only its sha256 is stored. A new link of the same kind replaces the older unused ones.
 */
export type AuthTokenPurpose = "reset" | "invite";

export const AUTH_TOKEN_TTL_MS: Record<AuthTokenPurpose, number> = {
  reset: 30 * 60_000,
  invite: 7 * 24 * 60 * 60_000,
};

export const hashAuthToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Link path for a token (both kinds open the same page). */
export const authTokenPath = (token: string) => `/atur-password/${token}`;

export async function createAuthToken(userId: string, purpose: AuthTokenPurpose, createdBy: string | null = null, now = new Date()): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.delete(schema.authTokens).where(and(eq(schema.authTokens.userId, userId), eq(schema.authTokens.purpose, purpose), isNull(schema.authTokens.usedAt)));
  await db.insert(schema.authTokens).values({
    id: `atk_${now.getTime()}_${randomBytes(4).toString("hex")}`,
    userId,
    purpose,
    tokenHash: hashAuthToken(token),
    expiresAt: new Date(now.getTime() + AUTH_TOKEN_TTL_MS[purpose]),
    createdBy,
    createdAt: now,
  });
  return token;
}

export interface ValidAuthToken {
  id: string;
  purpose: AuthTokenPurpose;
  userId: string;
  name: string;
  email: string;
  username: string;
  expiresAt: Date;
}

/** The token's account when the link is still good (unused, not expired), else null. */
export async function findAuthToken(token: string, now = new Date()): Promise<ValidAuthToken | null> {
  if (!/^[A-Za-z0-9_-]{30,64}$/.test(token || "")) return null;
  const [row] = await db.select({
    id: schema.authTokens.id, purpose: schema.authTokens.purpose, userId: schema.authTokens.userId, expiresAt: schema.authTokens.expiresAt,
    usedAt: schema.authTokens.usedAt, name: schema.users.name, email: schema.users.email, username: schema.users.username,
  }).from(schema.authTokens)
    .innerJoin(schema.users, eq(schema.users.id, schema.authTokens.userId))
    .where(eq(schema.authTokens.tokenHash, hashAuthToken(token))).limit(1);
  if (!row || row.usedAt || new Date(row.expiresAt).getTime() <= now.getTime()) return null;
  return {
    id: row.id, purpose: row.purpose as AuthTokenPurpose, userId: row.userId, name: row.name, email: row.email,
    username: row.username || row.email.split("@")[0], expiresAt: new Date(row.expiresAt),
  };
}

export async function markAuthTokenUsed(id: string, now = new Date()) {
  await db.update(schema.authTokens).set({ usedAt: now }).where(eq(schema.authTokens.id, id));
}
