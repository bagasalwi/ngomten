import { createHmac, timingSafeEqual } from "node:crypto";
import { secretsKeys } from "./secrets";

/**
 * Short-lived public links to stored post media, for Meta's servers: the official Instagram API
 * (a Facebook Page gets the files themselves, see facebook.ts) downloads every picture and video from a URL, while /api/storage keeps social/ uploads private.
 * A link names one storage key and its expiry, signed with a key derived from SOCIAL_SECRETS_KEY;
 * /api/social/media/<token>/<name> serves it until it expires.
 */
type Env = Record<string, string | undefined>;

export const MEDIA_LINK_TTL_MS = 2 * 3_600_000;
export const MEDIA_LINK_PREFIXES = ["content/", "renders/", "social/"] as const;

export class MediaLinkConfigError extends Error {}

function linkKey(env: Env): Buffer | null {
  const current = secretsKeys(env).current;
  return current ? createHmac("sha256", current).update("ngomten-media-link-v1").digest() : null;
}

function allowed(storageKey: string): boolean {
  return MEDIA_LINK_PREFIXES.some((prefix) => storageKey.startsWith(prefix)) && !storageKey.split("/").includes("..");
}

const sign = (key: Buffer, payload: string) => createHmac("sha256", key).update(payload).digest("base64url");

export function signMediaLink(storageKey: string, now: Date, env: Env = process.env): string {
  if (!allowed(storageKey)) throw new Error(`Media ini tidak bisa dibagikan ke Meta (${storageKey}).`);
  const key = linkKey(env);
  if (!key) throw new MediaLinkConfigError("SOCIAL_SECRETS_KEY belum diatur.");
  const payload = Buffer.from(JSON.stringify({ k: storageKey, e: Math.floor((now.getTime() + MEDIA_LINK_TTL_MS) / 1000) })).toString("base64url");
  return `${payload}.${sign(key, payload)}`;
}

/** The storage key a link names, or null when it is invalid, tampered with or expired. */
export function readMediaLink(token: string, now: Date, env: Env = process.env): string | null {
  const key = linkKey(env);
  const [payload, signature, extra] = String(token || "").split(".");
  if (!key || !payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(key, payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof data?.k !== "string" || typeof data?.e !== "number") return null;
    if (data.e * 1000 < now.getTime() || !allowed(data.k)) return null;
    return data.k;
  } catch {
    return null;
  }
}

/** The full link Meta downloads from: PUBLIC_APP_URL (else ORIGIN), which must be https. */
export function mediaLinkUrl(storageKey: string, now: Date, env: Env = process.env): string {
  const base = (env.PUBLIC_APP_URL || env.ORIGIN || "").trim().replace(/\/+$/, "");
  if (!/^https:\/\/[^\s/]+/.test(base)) throw new MediaLinkConfigError("PUBLIC_APP_URL harus diisi alamat https:// aplikasi ini.");
  const name = encodeURIComponent(storageKey.split("/").pop() || "media");
  return `${base}/api/social/media/${signMediaLink(storageKey, now, env)}/${name}`;
}
