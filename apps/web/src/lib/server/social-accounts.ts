import { db, schema } from "@ngomten/database";
import { and, asc, eq } from "drizzle-orm";
import { decryptSecret, encryptSecret, jsonObject, proxyHint, type MetaSecret } from "@ngomten/publishing";
import type { AccountStatus, SocialPlatform } from "@ngomten/publishing/src/rules";

/**
 * Social accounts (one Instagram, one Facebook Page and one TikTok per workspace). The secret column
 * holds the encrypted session (and, for Instagram, the password and proxy), or for an Instagram
 * account connected with a Meta token (metadata.connection "meta_token") and its Facebook Page the
 * Page token; only the columns below ever reach a browser. A Page's username is its name.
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
  /** When a Meta token stops working (null: it does not expire, or not a token account). */
  credentialExpiresAt: schema.socialAccounts.credentialExpiresAt,
  /** Saved Facebook Pages, connection ("session" | "meta_token"), pageName, storyUnsupported; never secrets. */
  metadata: schema.socialAccounts.metadata,
  createdAt: schema.socialAccounts.createdAt,
  updatedAt: schema.socialAccounts.updatedAt,
};

/** Decrypted secret of an account. */
export interface InstagramSecret { platform: "instagram"; settings: Record<string, unknown>; password?: string; proxy?: string | null }
export interface TikTokSecret { platform: "tiktok"; account: Record<string, unknown>; proxy?: string | null }
export type AccountSecret = InstagramSecret | TikTokSecret | MetaSecret;

/** How an Instagram account is connected: "meta_token" (Meta's API) or "session" (everything else). */
export function connectionOf(metadata: unknown): "meta_token" | "session" {
  return jsonObject(metadata).connection === "meta_token" ? "meta_token" : "session";
}

/**
 * An account's metadata after a (re)connect: what the person set (Facebook Pages) stays, the
 * connection is recorded (a session unless `extra` says otherwise), and marks that belonged to the
 * old connection (Story refused, the token's Page name) go.
 */
export function connectedMetadata(existing: unknown, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const metadata: Record<string, unknown> = { ...jsonObject(existing), connection: "session" };
  delete metadata.storyUnsupported;
  delete metadata.pageName;
  return { ...metadata, ...extra };
}

/**
 * "Bagikan juga ke Facebook" destinations saved on an Instagram account (metadata.facebookPages),
 * and the one the last post used (metadata.facebookLast: a page id, "" for Instagram's own link).
 */
export interface FacebookPage { id: string; name: string; type: "PAGE" | "USER" }
export const MAX_FACEBOOK_PAGES = 10;

export function facebookPagesOf(metadata: unknown): { pages: FacebookPage[]; last: string } {
  const value = (metadata && typeof metadata === "object" ? metadata : {}) as Record<string, any>;
  const pages = (Array.isArray(value.facebookPages) ? value.facebookPages : [])
    .map((page: any) => ({ id: String(page?.id ?? ""), name: String(page?.name ?? "").slice(0, 60), type: page?.type === "USER" ? "USER" as const : "PAGE" as const }))
    .filter((page: FacebookPage) => /^\d{5,30}$/.test(page.id))
    .slice(0, MAX_FACEBOOK_PAGES);
  const last = typeof value.facebookLast === "string" ? value.facebookLast : "";
  return { pages, last };
}

/** The list as the person entered it, checked; null with the problem when it is not usable. */
export function readFacebookPages(input: unknown): { pages: FacebookPage[] } | { error: string } {
  if (!Array.isArray(input)) return { error: "Daftar Page tidak valid." };
  if (input.length > MAX_FACEBOOK_PAGES) return { error: `Maksimal ${MAX_FACEBOOK_PAGES} Page.` };
  const pages: FacebookPage[] = [];
  for (const item of input) {
    const id = String((item as any)?.id ?? "").trim();
    const name = String((item as any)?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (!/^\d{5,30}$/.test(id)) return { error: "ID Page Facebook harus berupa angka (5–30 digit)." };
    if (!name) return { error: "Beri nama untuk setiap Page." };
    if (pages.some((page) => page.id === id)) continue;
    pages.push({ id, name, type: (item as any)?.type === "USER" ? "USER" : "PAGE" });
  }
  return { pages };
}

/** Saves the account's Facebook destinations (and/or the last one used), keeping other metadata. */
export async function saveFacebookPages(accountId: string, change: { pages?: FacebookPage[]; last?: string }) {
  const [row] = await db.select({ metadata: schema.socialAccounts.metadata }).from(schema.socialAccounts).where(eq(schema.socialAccounts.id, accountId)).limit(1);
  const metadata = { ...((row?.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<string, unknown>) };
  if (change.pages) metadata.facebookPages = change.pages;
  if (change.last !== undefined) metadata.facebookLast = change.last;
  await db.update(schema.socialAccounts).set({ metadata, updatedAt: new Date() }).where(eq(schema.socialAccounts.id, accountId));
  return facebookPagesOf(metadata);
}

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

/**
 * Saves a connected account (one per platform per workspace): new row, or the existing one updated.
 * Metadata is merged over what the account had; connecting again always sets `connection` and
 * clears `storyUnsupported` (a reconnect may follow a switch to a Business account).
 */
export async function saveConnectedAccount(
  workspaceId: string, platform: SocialPlatform, profile: { username: string; fullName?: string; userId?: string }, secret: AccountSecret,
  extra: { metadata?: Record<string, unknown>; credentialExpiresAt?: Date | null } = {},
) {
  const now = new Date();
  const existing = await accountRow(workspaceId, platform);
  const metadata = connectedMetadata(existing?.metadata, extra.metadata);
  const values = {
    displayName: (profile.fullName || profile.username || platform).slice(0, 255),
    username: profile.username.slice(0, 255),
    externalAccountId: (profile.userId || profile.username).slice(0, 255),
    secretData: encryptSecret(secret),
    proxyHint: proxyHint("proxy" in secret ? secret.proxy : null),
    credentialData: null,
    credentialExpiresAt: extra.credentialExpiresAt ?? null,
    metadata,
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
