import { error, json } from "@sveltejs/kit";
import { secretsConfigured, socialService, SocialServiceError, type ServiceLogin } from "@ngomten/publishing";
import type { SocialPlatform } from "@ngomten/publishing/src/rules";
import { accountRow, saveConnectedAccount, SOCIAL_ACCOUNT_PUBLIC_FIELDS } from "./social-accounts";
import { dropPageOfOtherAccount } from "./facebook-page";
import { db, schema } from "@ngomten/database";
import { eq } from "drizzle-orm";

/**
 * Logins in progress, bound to the workspace and person that started them (a login id from the
 * service is only accepted from them). Holds what the service does not return (the Instagram
 * password and proxy) until the account is saved, encrypted. In memory, 15 minutes.
 */
interface Pending { workspaceId: string; userId: string; platform: SocialPlatform; password?: string; proxy?: string | null; created: number }
const pending = new Map<string, Pending>();
const TTL = 15 * 60_000;

export function rememberLogin(loginId: string, value: Omit<Pending, "created">) {
  const now = Date.now();
  for (const [key, item] of pending) if (now - item.created > TTL) pending.delete(key);
  pending.set(loginId, { ...value, created: now });
}

export function pendingLogin(loginId: string, workspaceId: string, userId: string, platform: SocialPlatform): Pending {
  const item = pending.get(loginId);
  if (!item || item.workspaceId !== workspaceId || item.userId !== userId || item.platform !== platform || Date.now() - item.created > TTL) {
    throw error(404, { error: "NotFound", message: "Proses login sudah berakhir. Mulai lagi." } as App.Error);
  }
  return item;
}

export function requireSecrets() {
  if (!secretsConfigured()) throw error(503, { error: "Unavailable", message: "Publikasi belum diaktifkan di server ini." } as App.Error);
}

/** What the browser sees of a login: never the session. On "connected" the account is saved first. */
export async function loginResponse(login: ServiceLogin, item: Pending) {
  if (login.state === "connected" && login.result) {
    const profile = { username: String(login.result.username || ""), fullName: String(login.result.fullName || ""), userId: String(login.result.userId || "") };
    const before = item.platform === "instagram" ? await accountRow(item.workspaceId, "instagram") : null;
    const id = item.platform === "instagram"
      ? await saveConnectedAccount(item.workspaceId, "instagram", profile, { platform: "instagram", settings: login.result.settings || {}, password: item.password, proxy: item.proxy })
      : await saveConnectedAccount(item.workspaceId, "tiktok", profile, { platform: "tiktok", account: login.result.account || {}, proxy: item.proxy });
    pending.delete(login.loginId);
    // Another Instagram account: posts must not keep going to the old one's Facebook Page.
    const facebookDropped = item.platform === "instagram" && await dropPageOfOtherAccount(item.workspaceId, before?.username, profile.username);
    const [account] = await db.select(SOCIAL_ACCOUNT_PUBLIC_FIELDS).from(schema.socialAccounts).where(eq(schema.socialAccounts.id, id)).limit(1);
    return json({ state: "connected", account, ...(facebookDropped ? { facebookDropped } : {}) });
  }
  if (login.state === "failed" || login.state === "timeout") pending.delete(login.loginId);
  const { result: _result, ...visible } = login;
  return json(visible);
}

export function serviceErrorResponse(err: unknown) {
  if (err instanceof SocialServiceError) return json({ state: "failed", message: err.message }, { status: err.status === 404 ? 404 : 503 });
  throw err;
}

export const service = () => socialService();

/** TikTok connection is on (SOCIAL_TIKTOK_ENABLED=1: social-service + Steel installed). */
export const tiktokEnabled = () => process.env.SOCIAL_TIKTOK_ENABLED === "1";
/** The login window needs the reverse proxy to forward /social-view/* to social-service (SOCIAL_TIKTOK_WINDOW=1). */
export const tiktokWindowEnabled = () => process.env.SOCIAL_TIKTOK_WINDOW === "1";
/** The Instagram login window uses the same Steel browser and /social-view/ route as TikTok's. */
export const instagramWindowEnabled = () => (process.env.SOCIAL_INSTAGRAM_WINDOW ?? process.env.SOCIAL_TIKTOK_WINDOW) === "1";
