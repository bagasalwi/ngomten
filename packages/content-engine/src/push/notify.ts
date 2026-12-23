/**
 * Push notifications: what each event says, who gets it and the sending itself.
 *
 * - Content and render events go to the content's creator (and, for a render, the person who
 *   asked for it), publication events to the post's creator and the content's creator, account
 *   events to the workspace's admins. Only people who may still enter the workspace get them,
 *   on each device where they turned that type on.
 * - Sending never blocks or fails the caller: `notifyPush` returns at once, every request has a
 *   short timeout, errors are logged, and subscriptions the push service calls gone are deleted.
 * - Without VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT the whole feature is off.
 */
import { checkVapidKeys, sendWebPush, type PushSubscriptionKeys, type VapidKeys, type WebPushResult } from "./web-push";

export const PUSH_TYPES = ["content", "render", "publication", "account", "security"] as const;
export type PushType = (typeof PUSH_TYPES)[number];
export type PushPreferences = Record<PushType, boolean>;

/** Everything on: who gets a type is decided by the event (creator, admins), not here. */
export const DEFAULT_PUSH_PREFERENCES: PushPreferences = { content: true, render: true, publication: true, account: true, security: true };

export const PUSH_TYPE_COPY: Record<PushType, { label: string; hint: string }> = {
  content: { label: "Konten siap", hint: "Link atau file yang Anda kirim selesai diproses dan caption-nya sudah ditulis." },
  render: { label: "Render selesai atau gagal", hint: "Video dan carousel yang dirender di server." },
  publication: { label: "Post tayang atau gagal", hint: "Post Instagram dan TikTok yang Anda buat." },
  account: { label: "Akun perlu login ulang", hint: "Untuk admin workspace: akun publikasi yang sesinya berakhir." },
  security: { label: "Masuk dari perangkat baru", hint: "Akun Ngomten Anda dipakai masuk dari browser atau perangkat yang belum pernah tercatat." },
};

export function normalizePushPreferences(raw: unknown): PushPreferences {
  let value = raw;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { value = null; }
  }
  const input = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return Object.fromEntries(PUSH_TYPES.map((type) => [type, typeof input[type] === "boolean" ? input[type] : DEFAULT_PUSH_PREFERENCES[type]])) as PushPreferences;
}

/** What the service worker shows: title, body, the page a tap opens, and a tag (same tag = replaced). */
export interface PushMessage {
  title: string;
  body: string;
  url: string;
  tag: string;
  /** The tap switches to this workspace first, so the page is not "not found" for a multi-workspace user. */
  workspaceId?: string;
}

export interface PushEvent {
  type: PushType;
  workspaceId: string;
  /** People the event is about, most important first (the creator). Empty values are skipped. */
  userIds: Array<string | null | undefined>;
  /** Also every admin of the workspace (account events). */
  workspaceAdmins?: boolean;
  message: PushMessage;
  /** Seconds the push service keeps it for a device that is offline. */
  ttl?: number;
  /** "high" for failures and accounts: delivered at once even to a phone saving battery. */
  urgency?: "normal" | "high";
}

export interface StoredPushSubscription extends PushSubscriptionKeys {
  id: string;
  userId: string;
  preferences: unknown;
}

export interface PushStore {
  /** Of these users, the ones who may enter the workspace (members, or App Admins). */
  workspaceUsers(workspaceId: string, userIds: string[]): Promise<string[]>;
  /** Members with the admin role in the workspace. */
  workspaceAdmins(workspaceId: string): Promise<string[]>;
  subscriptionsOf(userIds: string[]): Promise<StoredPushSubscription[]>;
  markDelivered(id: string, at: Date): Promise<void>;
  remove(id: string): Promise<void>;
}

type Env = Record<string, string | undefined>;
let checked: { key: string; keys: VapidKeys | null } | null = null;

/** The VAPID keys from the environment, or null (feature off; a broken setting is logged once). */
export function pushConfig(env: Env = process.env): VapidKeys | null {
  const keys = { publicKey: (env.VAPID_PUBLIC_KEY || "").trim(), privateKey: (env.VAPID_PRIVATE_KEY || "").trim(), subject: (env.VAPID_SUBJECT || "").trim() };
  if (!keys.publicKey && !keys.privateKey) return null;
  const key = `${keys.publicKey}|${keys.privateKey}|${keys.subject}`;
  if (checked?.key === key) return checked.keys;
  const problem = checkVapidKeys(keys);
  if (problem) console.warn(`[Push] Notifikasi mati: ${problem}`);
  checked = { key, keys: problem ? null : keys };
  return checked.keys;
}

const clip = (value: string, max: number) => {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
};

/** The JSON the service worker receives (well under the 3.9 KB a message may carry). */
export function pushPayload(message: PushMessage): string {
  return JSON.stringify({
    title: clip(message.title, 80) || "Ngomten",
    body: clip(message.body, 180),
    url: message.url.startsWith("/") && !message.url.startsWith("//") ? message.url : "/dashboard",
    tag: clip(message.tag, 64),
    ...(message.workspaceId ? { workspaceId: message.workspaceId } : {}),
  });
}

/** Who gets the event, in order: its people (creator first), then the admins, each once, only those still in the workspace. */
export async function recipientsFor(event: PushEvent, store: Pick<PushStore, "workspaceUsers" | "workspaceAdmins">): Promise<string[]> {
  const ordered: string[] = [];
  for (const id of event.userIds) if (id && !ordered.includes(id)) ordered.push(id);
  // Account security notices belong to the person, not to a workspace.
  if (event.type === "security") return ordered;
  if (event.workspaceAdmins) for (const id of await store.workspaceAdmins(event.workspaceId)) if (!ordered.includes(id)) ordered.push(id);
  if (!ordered.length) return [];
  const allowed = new Set(await store.workspaceUsers(event.workspaceId, ordered));
  return ordered.filter((id) => allowed.has(id));
}

export interface DeliverDeps {
  store: PushStore;
  vapid: VapidKeys;
  send?: (subscription: PushSubscriptionKeys, payload: string, vapid: VapidKeys, options: { ttl?: number; timeoutMs?: number; urgency?: "normal" | "high" }) => Promise<WebPushResult>;
  now?: () => Date;
  log?: (message: string) => void;
  timeoutMs?: number;
}

export interface DeliveryReport { sent: number; removed: number; failed: number }

/** Sends one event to every device that wants it. Resolves (never rejects) with what happened. */
export async function deliverPushEvent(event: PushEvent, deps: DeliverDeps): Promise<DeliveryReport> {
  const report: DeliveryReport = { sent: 0, removed: 0, failed: 0 };
  const log = deps.log ?? ((message: string) => console.warn(message));
  try {
    const users = await recipientsFor(event, deps.store);
    if (!users.length) return report;
    const subscriptions = (await deps.store.subscriptionsOf(users))
      .filter((subscription) => normalizePushPreferences(subscription.preferences)[event.type])
      .sort((a, b) => users.indexOf(a.userId) - users.indexOf(b.userId));
    if (!subscriptions.length) return report;
    const payload = pushPayload({ workspaceId: event.workspaceId, ...event.message });
    const send = deps.send ?? sendWebPush;
    await Promise.all(subscriptions.map(async (subscription) => {
      const result = await send(subscription, payload, deps.vapid, { ttl: event.ttl ?? 24 * 3600, timeoutMs: deps.timeoutMs ?? 5000, urgency: event.urgency ?? "normal" })
        .catch((error): WebPushResult => ({ ok: false, status: 0, gone: false, error: error instanceof Error ? error.message : String(error) }));
      if (result.ok) {
        report.sent++;
        await deps.store.markDelivered(subscription.id, deps.now?.() ?? new Date()).catch(() => {});
      } else if (result.gone) {
        report.removed++;
        await deps.store.remove(subscription.id).catch((error) => log(`[Push] Could not remove gone subscription ${subscription.id}: ${error?.message || error}`));
      } else {
        report.failed++;
        log(`[Push] ${event.type} to ${subscription.id} failed (${result.status}): ${result.error || "unknown error"}`);
      }
    }));
  } catch (error) {
    log(`[Push] ${event.type} not sent: ${error instanceof Error ? error.message : String(error)}`);
  }
  return report;
}

// --- events -------------------------------------------------------------------------------------

const PLATFORM_LABEL: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", facebook: "Facebook" };
const platformLabel = (platform: string) => PLATFORM_LABEL[platform] || platform;
/** " @username", or a Facebook Page's plain name. */
const handle = (username: string | null | undefined, platform: string) => (!username ? "" : platform === "facebook" ? ` ${username}` : ` @${username.replace(/^@/, "")}`);
/** A content's name for a notification: its title, unless that is still the bare link. */
const contentName = (title?: string | null) => (title && !/^https?:\/\/\S+$/.test(title.trim()) ? title : "Konten baru");

export interface ContentRef { id: string; title?: string | null; workspaceId: string; createdBy?: string | null }

/** CONTENT_PROCESS ended (Bedah hands over to it): ready, ready without a caption, or failed. */
export function contentProcessedEvent(content: ContentRef & { contentStatus?: string | null }, failure?: string | null): PushEvent {
  const body = failure
    ? `Konten gagal diproses. ${clip(failure, 110)}`
    : content.contentStatus === "caption_failed"
      ? "Konten siap, tapi caption belum dibuat. Buat dari editor."
      : "Konten siap. Cek desain dan caption-nya.";
  return {
    type: "content", workspaceId: content.workspaceId, userIds: [content.createdBy],
    message: { title: contentName(content.title), body, url: `/content/${content.id}`, tag: `content-${content.id}` },
    urgency: failure ? "high" : "normal",
  };
}

/** A server render (video, or carousel with IMAGE_RENDER_EXECUTOR=server) finished or gave up. */
export function renderEvent(input: { content: ContentRef; output: { id: string; name?: string | null; type?: string | null }; requestedBy?: string | null; ok: boolean }): PushEvent {
  const what = clip(input.output.name || (input.output.type === "video" ? "Reels" : "Carousel"), 60);
  return {
    type: "render", workspaceId: input.content.workspaceId, userIds: [input.requestedBy, input.content.createdBy],
    message: {
      title: contentName(input.content.title),
      body: input.ok ? `Render selesai · ${what}. Siap di-download atau dipublikasikan.` : `Render gagal · ${what}. Buka editor untuk mencoba lagi.`,
      url: `/content/${input.content.id}?output=${encodeURIComponent(input.output.id)}`,
      tag: `render-${input.output.id}`,
    },
    ttl: 6 * 3600,
    urgency: input.ok ? "normal" : "high",
  };
}

/** One target of a post is online, or failed for good (not a retry that is still queued). */
export function publicationEvent(input: {
  publicationId: string; workspaceId: string; platform: string; username?: string | null; story?: boolean;
  ok: boolean; error?: string | null; contentTitle?: string | null; postCreatedBy?: string | null; contentCreatedBy?: string | null;
  /** The platform did not answer: it may be online already (Publikasi: "Perlu dicek"). */
  needsCheck?: boolean;
}): PushEvent {
  const where = `${platformLabel(input.platform)}${handle(input.username, input.platform)}`;
  const what = input.story ? "Story" : "Post";
  const reason = clip(input.error || "Buka Publikasi untuk melihat alasannya.", 120);
  return {
    type: "publication", workspaceId: input.workspaceId, userIds: [input.postCreatedBy, input.contentCreatedBy],
    message: {
      title: input.contentTitle ? contentName(input.contentTitle) : `${what} ${platformLabel(input.platform)}`,
      body: input.ok ? `${what} tayang di ${where}.` : input.needsCheck ? `${what} perlu dicek di ${where}. ${reason}` : `${what} gagal di ${where}. ${reason}`,
      url: "/posts",
      tag: `post-${input.publicationId}`,
    },
    urgency: input.ok ? "normal" : "high",
  };
}

/** An account went from working to needs_login (sent once per transition). */
export function accountNeedsLoginEvent(account: { id: string; workspaceId: string; platform: string; username?: string | null }): PushEvent {
  return {
    type: "account", workspaceId: account.workspaceId, userIds: [], workspaceAdmins: true,
    message: {
      title: "Akun perlu login ulang",
      body: `${platformLabel(account.platform)}${handle(account.username, account.platform)}: sesinya berakhir. Hubungkan lagi di Akun publikasi supaya post bisa tayang.`,
      url: "/publishing",
      tag: `account-${account.id}`,
    },
    urgency: "high",
  };
}

export function testEvent(workspaceId: string, userId: string): PushEvent {
  return {
    type: "content", workspaceId, userIds: [userId],
    message: { title: "Tes notifikasi", body: "Notifikasi Ngomten sudah jalan di perangkat ini.", url: "/notifications", tag: "push-test" },
    ttl: 600,
  };
}
