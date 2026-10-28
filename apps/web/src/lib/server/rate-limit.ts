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

/** The client address behind the reverse proxy. */
export function clientAddress(request: Request, fallback: () => string): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || fallback();
}

export const LIMITS = {
  /** Social account logins: 5 per 10 minutes per person and address. */
  socialLogin: { windowMs: 10 * 60_000, max: 5 },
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
  /** Instagram music search: 30 per 10 minutes per person (each is an Instagram request). */
  musicSearch: { windowMs: 10 * 60_000, max: 30 },
} satisfies Record<string, RateLimit>;
