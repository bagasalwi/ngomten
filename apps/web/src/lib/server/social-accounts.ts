import { db, schema } from "@mokusocial/database";
import { and, asc, eq } from "drizzle-orm";
import { decryptSecret, encryptSecret, proxyHint } from "@mokusocial/publishing";
import type { AccountStatus, SocialPlatform } from "@mokusocial/publishing/src/rules";

/**
 * Social accounts (one Instagram and one TikTok per workspace). The secret column holds the
 * encrypted session (and, for Instagram, the password and proxy); only the columns below ever
 * reach a browser.
 */
export const SOCIAL_ACCOUNT_PUBLIC_FIELDS = {
  id: schema.socialAccounts.id,
  platform: schema.socialAccounts.platform,
  displayName: schema.socialAccounts.displayName,
  username: schema.socialAccounts.username,
  externalAccountId: schema.socialAccounts.externalAccountId,
  proxyHint: schema.socialAccounts.proxyHint,
  status: schema.socialAccounts.status,
  statusMessage: schema.socialAccounts.statusMessage,
  isActive: schema.socialAccounts.isActive,
  lastUsedAt: schema.socialAccounts.lastUsedAt,
  lastPublishedAt: schema.socialAccounts.lastPublishedAt,
  createdAt: schema.socialAccounts.createdAt,
  updatedAt: schema.socialAccounts.updatedAt,
};

/** Decrypted secret of an account. */
export interface InstagramSecret { platform: "instagram"; settings: Record<string, unknown>; password?: string; proxy?: string | null }
export interface TikTokSecret { platform: "tiktok"; account: Record<string, unknown>; proxy?: string | null }
export type AccountSecret = InstagramSecret | TikTokSecret;

export function listSocialAccounts(workspaceId: string) {
  return db.select(SOCIAL_ACCOUNT_PUBLIC_FIELDS).from(schema.socialAccounts)
    .where(eq(schema.socialAccounts.workspaceId, workspaceId)).orderBy(asc(schema.socialAccounts.platform));
}

export async function accountRow(workspaceId: string, platform: SocialPlatform) {
  const [row] = await db.select().from(schema.socialAccounts)
    .where(and(eq(schema.socialAccounts.workspaceId, workspaceId), eq(schema.socialAccounts.platform, platform))).limit(1);
  return row ?? null;
}

export function readSecret<T extends AccountSecret>(row: { secretData: string | null }): T | null {
  return row.secretData ? decryptSecret<T>(row.secretData) : null;
}

/** Saves a connected account (one per platform per workspace): new row, or the existing one updated. */
export async function saveConnectedAccount(workspaceId: string, platform: SocialPlatform, profile: { username: string; fullName?: string; userId?: string }, secret: AccountSecret) {
  const now = new Date();
  const existing = await accountRow(workspaceId, platform);
  const values = {
    displayName: (profile.fullName || profile.username || platform).slice(0, 255),
    username: profile.username.slice(0, 255),
    externalAccountId: (profile.userId || profile.username).slice(0, 255),
    secretData: encryptSecret(secret),
    proxyHint: proxyHint(secret.proxy),
    credentialData: null,
    status: "active" as AccountStatus,
    statusMessage: null,
    isActive: true,
    updatedAt: now,
  };
  if (existing) {
    await db.update(schema.socialAccounts).set(values).where(eq(schema.socialAccounts.id, existing.id));
    return existing.id;
  }
  const id = `sa_${platform.slice(0, 2)}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await db.insert(schema.socialAccounts).values({ id, workspaceId, platform, ...values, createdAt: now });
  return id;
}

export async function disconnectAccount(id: string) {
  await db.update(schema.socialAccounts).set({ secretData: null, status: "disconnected", statusMessage: null, isActive: false, updatedAt: new Date() })
    .where(eq(schema.socialAccounts.id, id));
}
