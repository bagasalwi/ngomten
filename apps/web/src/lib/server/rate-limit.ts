/**
 * In-memory sliding-window rate limits (one web process). Keys combine the action, the user and
 * the client address, so one person cannot hammer a login and a shared IP is not punished for others.
 */
const buckets = new Map<string, number[]>();

export interface RateLimit { windowMs: number; max: number }

/** Records a hit; false when `key` already used up its window. */
export function rateLimited(key: string, limit: RateLimit, now = Date.now()): boolean {
  const hits = (buckets.get(key) || []).filter((at) => now - at < limit.windowMs);
  if (hits.length >= limit.max) { buckets.set(key, hits); return true; }
  hits.push(now);
  buckets.set(key, hits);
  if (buckets.size > 10_000) for (const [k, v] of buckets) if (!v.some((at) => now - at < limit.windowMs)) buckets.delete(k);
  return false;
}

/** Forgets every hit of `key` (a successful login clears that account's failed tries). */
export function clearRateLimit(key: string): void {
  buckets.delete(key);
}

const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^[0-9a-f:.]+$/i;
const isIp = (value: string) => (IPV4.test(value) || (value.includes(":") && IPV6.test(value))) && value.length <= 45;
const isLoopback = (value: string) => /^127\./.test(value) || value === "::1" || /^::ffff:127\./i.test(value);

/**
 * The client address. Production runs behind Cloudflare and nginx/Caddy on 127.0.0.1: when the
 * direct peer is loopback, Cloudflare's CF-Connecting-IP names the visitor, else the last
 * X-Forwarded-For hop (the one our proxy appended). The first X-Forwarded-For value is whatever
 * the client sent, so it is never used. A peer that is not loopback is the client itself.
 */
export function clientAddress(request: Request, peer?: () => string): string {
  let direct = "";
  try { direct = peer?.() || ""; } catch { direct = ""; }
  if (!direct || isLoopback(direct)) {
    const cloudflare = request.headers.get("cf-connecting-ip")?.trim() || "";
    if (isIp(cloudflare)) return cloudflare;
    const hops = (request.headers.get("x-forwarded-for") || "").split(",").map((hop) => hop.trim()).filter(Boolean);
    const last = hops.at(-1) || "";
    if (isIp(last)) return last;
    const real = request.headers.get("x-real-ip")?.trim() || "";
    if (isIp(real)) return real;
  }
  return direct || "unknown";
}

export const LIMITS = {
  /** Sign-in: 10 tries per 15 minutes per account name and per address. */
  login: { windowMs: 15 * 60_000, max: 10 },
  /** The code of two-step verification: 6 tries per 15 minutes per account and per address. */
  twoFactor: { windowMs: 15 * 60_000, max: 6 },
  /** Lupa password: 5 requests per 15 minutes per address, 3 emails per hour per account. */
  forgotByAddress: { windowMs: 15 * 60_000, max: 5 },
  forgotByAccount: { windowMs: 60 * 60_000, max: 3 },
  /** Opening/using a password link: 20 per 15 minutes per address (tokens are long; this stops scans). */
  passwordLink: { windowMs: 15 * 60_000, max: 20 },
  /** The account page's current-password checks: 10 per 15 minutes per account. */
  accountPassword: { windowMs: 15 * 60_000, max: 10 },
  /** Social account logins: 5 per 10 minutes per person and address. */
  socialLogin: { windowMs: 10 * 60_000, max: 5 },
  /** Meta token checks and connects (Akun publikasi → Token Meta): 10 per 10 minutes per person and address (one try is a check plus a connect). */
  // Siapkan publikasi checks, re-checks after Perpanjang, then connects.
  metaToken: { windowMs: 10 * 60_000, max: 20 },
  /** Login codes: 10 per 10 minutes. */
  socialCode: { windowMs: 10 * 60_000, max: 10 },
  /** New posts: 20 per hour per person. */
  socialPost: { windowMs: 60 * 60_000, max: 20 },
  /** Media uploads: 60 per hour per person. */
  socialUpload: { windowMs: 60 * 60_000, max: 60 },
  /** Uploads in pieces started (every file over 5 MB, one per file): 300 per hour per person; resuming one does not count. */
  chunkedUpload: { windowMs: 60 * 60_000, max: 300 },
  sourceDrafts: { windowMs: 60 * 60_000, max: 60 },
  /** "Saran AI" for Judul: 40 per hour per person (each is one AI call). */
  titleIdeas: { windowMs: 60 * 60_000, max: 40 },
  /** The editor's other AI helpers (facts, labels, quote translation, lyrics, romaji): 40 per hour per person and helper. */
  aiAssist: { windowMs: 60 * 60_000, max: 40 },
  /** Instagram music search: 30 per 10 minutes per person (each is an Instagram request). */
  musicSearch: { windowMs: 10 * 60_000, max: 30 },
  /** "Cari gambar": 60 searches per hour per person (each is one web search, the first also one AI call). */
  imageSearch: { windowMs: 60 * 60_000, max: 60 },
  /** Pictures taken from a search into a content: 120 per hour per person. */
  imageImport: { windowMs: 60 * 60_000, max: 120 },
} satisfies Record<string, RateLimit>;

/** The editor's AI helpers, per person and helper: an Indonesian message once the hour is used up, else null. */
export function aiAssistLimited(helper: string, userId: string): string | null {
  return rateLimited(`ai-${helper}:${userId}`, LIMITS.aiAssist) ? "Terlalu banyak permintaan AI dalam satu jam. Coba lagi nanti." : null;
}

const loginUserKey =(username: string) => `login-user:${username.trim().toLowerCase().slice(0, 255)}`;

/** Sign-in throttle, keyed on the account name and on the address. Indonesian message, or null. */
export function loginThrottled(username: string, address: string): string | null {
  // Both keys count every try, so neither guessing one account from many addresses nor many
  // accounts from one address gets past 10 tries in 15 minutes.
  const byName = rateLimited(loginUserKey(username), LIMITS.login);
  const byAddress = rateLimited(`login-ip:${address}`, LIMITS.login);
  return byName || byAddress ? "Terlalu banyak percobaan masuk. Tunggu 15 menit lalu coba lagi." : null;
}

/** A correct password: that account's earlier tries no longer count (the address's still do). */
export function loginSucceeded(username: string): void {
  clearRateLimit(loginUserKey(username));
}

/** Two-step code at sign-in: per account and per address. Indonesian message, or null. */
export function twoFactorThrottled(userId: string, address: string): string | null {
  const byAccount = rateLimited(`2fa-user:${userId}`, LIMITS.twoFactor);
  const byAddress = rateLimited(`2fa-ip:${address}`, LIMITS.twoFactor);
  return byAccount || byAddress ? "Terlalu banyak kode yang salah. Tunggu 15 menit lalu masuk lagi." : null;
}

/** The account page asks for the current password before changes: at most 10 tries per 15 minutes. */
export function accountPasswordThrottled(userId: string): string | null {
  return rateLimited(`account-password:${userId}`, LIMITS.accountPassword) ? "Terlalu banyak percobaan. Tunggu 15 menit lalu coba lagi." : null;
}
