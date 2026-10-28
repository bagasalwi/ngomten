/**
 * push_subscriptions (0040): saving a browser's subscription, its per-type preferences, the
 * device list of an account, and the PushStore the sender uses.
 */
import { createHash, randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@mokusocial/database";
import { b64url, type PushSubscriptionKeys } from "./web-push";
import { normalizePushPreferences, type PushPreferences, type PushStore, type StoredPushSubscription } from "./notify";

/**
 * Push services browsers use (Chrome/Edge/Samsung/Opera: FCM; Firefox: Mozilla; Safari: Apple;
 * Windows). The server posts to the endpoint, so anything else is refused (no requests to
 * arbitrary or internal addresses).
 */
const PUSH_SERVICE_HOSTS = ["fcm.googleapis.com", "android.googleapis.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com"];

export const endpointHash = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex");

/** A browser PushSubscription (its toJSON()) as sent by the page, or null when it is not one. */
export function parsePushSubscription(input: unknown): PushSubscriptionKeys | null {
  const value = input && typeof input === "object" ? (input as Record<string, any>) : null;
  const endpoint = typeof value?.endpoint === "string" ? value.endpoint.trim() : "";
  const p256dh = typeof value?.keys?.p256dh === "string" ? value.keys.p256dh.trim() : "";
  const auth = typeof value?.keys?.auth === "string" ? value.keys.auth.trim() : "";
  if (!endpoint || endpoint.length > 1024 || !p256dh || p256dh.length > 255 || !auth || auth.length > 64) return null;
  let url: URL;
  try { url = new URL(endpoint); } catch { return null; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  if (!PUSH_SERVICE_HOSTS.some((known) => host === known || host.endsWith(`.${known}`))) return null;
  const key = b64url.decode(p256dh);
  if (key.length !== 65 || key[0] !== 4 || b64url.decode(auth).length < 16) return null;
  return { endpoint, p256dh, auth };
}

/** "Chrome · Android", "Safari · iPhone": enough to tell one's devices apart. */
export function deviceLabel(userAgent: string | null | undefined): string {
  const ua = String(userAgent || "");
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows"
    : /Macintosh|Mac OS X/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux" : "";
  const browser = /SamsungBrowser/.test(ua) ? "Samsung Internet" : /EdgA?\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera"
    : /Firefox\/|FxiOS/.test(ua) ? "Firefox" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Safari\/|iPhone|iPad|Macintosh/.test(ua) ? "Safari" : "";
  return [browser, os].filter(Boolean).join(" · ") || "Browser";
}

export interface PushDevice {
  id: string;
  label: string;
  endpointHash: string;
  workspaceId: string | null;
  preferences: PushPreferences;
  createdAt: Date;
  lastSuccessAt: Date | null;
}

type Row = typeof schema.pushSubscriptions.$inferSelect;
const toDevice = (row: Row): PushDevice => ({
  id: row.id, label: row.userAgent || "Browser", endpointHash: row.endpointHash, workspaceId: row.workspaceId ?? null,
  preferences: normalizePushPreferences(row.preferences), createdAt: row.createdAt, lastSuccessAt: row.lastSuccessAt ?? null,
});

/**
 * Turns notifications on for this browser. One row per endpoint: the account that turns it on
 * last owns it (a shared phone stops notifying the previous account). Without `preferences` a
 * known row keeps its choices; `replacesEndpoint` (the browser renewed its subscription) carries
 * the old row's choices over and removes it.
 */
export async function savePushSubscription(input: {
  userId: string; workspaceId: string | null; subscription: PushSubscriptionKeys; userAgent?: string | null; preferences?: unknown; replacesEndpoint?: string | null;
}): Promise<PushDevice> {
  const hash = endpointHash(input.subscription.endpoint);
  const now = new Date();
  let preferences = input.preferences === undefined || input.preferences === null ? undefined : normalizePushPreferences(input.preferences);
  if (input.replacesEndpoint && input.replacesEndpoint !== input.subscription.endpoint) {
    const oldHash = endpointHash(input.replacesEndpoint);
    const [old] = await db.select().from(schema.pushSubscriptions)
      .where(and(eq(schema.pushSubscriptions.endpointHash, oldHash), eq(schema.pushSubscriptions.userId, input.userId))).limit(1);
    if (old) {
      preferences ??= normalizePushPreferences(old.preferences);
      await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, old.id));
    }
  }
  const values = {
    userId: input.userId,
    workspaceId: input.workspaceId,
    endpoint: input.subscription.endpoint,
    p256dh: input.subscription.p256dh,
    auth: input.subscription.auth,
    userAgent: deviceLabel(input.userAgent).slice(0, 120),
    updatedAt: now,
  };
  await db.insert(schema.pushSubscriptions)
    .values({ id: `push_${randomUUID()}`, endpointHash: hash, createdAt: now, preferences: preferences ?? normalizePushPreferences(null), ...values })
    .onDuplicateKeyUpdate({ set: preferences ? { ...values, preferences } : values });
  const [row] = await db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.endpointHash, hash)).limit(1);
  return row ? toDevice(row) : { id: "", label: values.userAgent, endpointHash: hash, workspaceId: input.workspaceId, preferences: preferences ?? normalizePushPreferences(null), createdAt: now, lastSuccessAt: null };
}

export async function listPushDevices(userId: string): Promise<PushDevice[]> {
  const rows = await db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, userId));
  return rows.map(toDevice).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/** One of this account's devices (another account's id is "not found"). */
export async function findPushDevice(userId: string, id: string): Promise<(PushDevice & { keys: PushSubscriptionKeys }) | null> {
  const [row] = await db.select().from(schema.pushSubscriptions)
    .where(and(eq(schema.pushSubscriptions.id, id), eq(schema.pushSubscriptions.userId, userId))).limit(1);
  return row ? { ...toDevice(row), keys: { endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth } } : null;
}

export async function updatePushPreferences(userId: string, id: string, preferences: unknown): Promise<PushPreferences | null> {
  if (!(await findPushDevice(userId, id))) return null;
  const next = normalizePushPreferences(preferences);
  await db.update(schema.pushSubscriptions).set({ preferences: next, updatedAt: new Date() })
    .where(and(eq(schema.pushSubscriptions.id, id), eq(schema.pushSubscriptions.userId, userId)));
  return next;
}

export async function deletePushSubscription(userId: string, id: string): Promise<boolean> {
  if (!(await findPushDevice(userId, id))) return false;
  await db.delete(schema.pushSubscriptions).where(and(eq(schema.pushSubscriptions.id, id), eq(schema.pushSubscriptions.userId, userId)));
  return true;
}

export const databasePushStore: PushStore = {
  async workspaceUsers(workspaceId, userIds) {
    if (!userIds.length) return [];
    const [members, admins] = await Promise.all([
      db.select({ userId: schema.workspaceMembers.userId }).from(schema.workspaceMembers)
        .where(and(eq(schema.workspaceMembers.workspaceId, workspaceId), inArray(schema.workspaceMembers.userId, userIds))),
      // The App Admin may enter every workspace.
      db.select({ id: schema.users.id }).from(schema.users).where(and(inArray(schema.users.id, userIds), eq(schema.users.role, "admin"))),
    ]);
    return [...new Set([...members.map((row) => row.userId), ...admins.map((row) => row.id)])];
  },
  async workspaceAdmins(workspaceId) {
    const rows = await db.select({ userId: schema.workspaceMembers.userId }).from(schema.workspaceMembers)
      .where(and(eq(schema.workspaceMembers.workspaceId, workspaceId), eq(schema.workspaceMembers.role, "admin")));
    return rows.map((row) => row.userId);
  },
  async subscriptionsOf(userIds): Promise<StoredPushSubscription[]> {
    if (!userIds.length) return [];
    const rows = await db.select().from(schema.pushSubscriptions).where(inArray(schema.pushSubscriptions.userId, userIds));
    return rows.map((row) => ({ id: row.id, userId: row.userId, endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth, preferences: row.preferences }));
  },
  async markDelivered(id, at) {
    await db.update(schema.pushSubscriptions).set({ lastSuccessAt: at }).where(eq(schema.pushSubscriptions.id, id));
  },
  async remove(id) {
    await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, id));
  },
};
