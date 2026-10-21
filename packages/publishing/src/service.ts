/**
 * Client for the internal social-service (apps/social-service): 127.0.0.1 + X-Internal-Token.
 * Callers pass decrypted secrets and store the session it returns, encrypted.
 */
export class SocialServiceError extends Error {
  constructor(message: string, readonly status = 502) { super(message); }
}

export interface SocialServiceOptions { url?: string; token?: string; fetch?: typeof fetch }

export function socialService(options: SocialServiceOptions = {}) {
  const base = (options.url || process.env.SOCIAL_SERVICE_URL || "http://127.0.0.1:3021").replace(/\/$/, "");
  const token = options.token ?? process.env.SOCIAL_SERVICE_TOKEN ?? "";
  const doFetch = options.fetch ?? fetch;
  async function call<T>(method: string, path: string, body?: unknown, timeoutMs = 60_000): Promise<T> {
    if (!token) throw new SocialServiceError("Layanan publikasi belum dikonfigurasi (SOCIAL_SERVICE_TOKEN).", 503);
    let response: Response;
    try {
      response = await doFetch(`${base}${path}`, {
        method,
        headers: { "Content-Type": "application/json", "X-Internal-Token": token },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      throw new SocialServiceError(timedOut ? "Layanan publikasi tidak menjawab tepat waktu." : "Layanan publikasi tidak bisa dihubungi.", 503);
    }
    if (response.status === 404) throw new SocialServiceError("Proses login sudah berakhir. Mulai lagi.", 404);
    // 4xx: refused before doing anything (bad token or data); 5xx: it failed while working.
    if (!response.ok) throw new SocialServiceError("Layanan publikasi menolak permintaan.", response.status);
    return (await response.json()) as T;
  }
  return {
    get: <T>(path: string, timeoutMs?: number) => call<T>("GET", path, undefined, timeoutMs),
    post: <T>(path: string, body: unknown, timeoutMs?: number) => call<T>("POST", path, body, timeoutMs),
    delete: <T>(path: string) => call<T>("DELETE", path),
  };
}

/**
 * A JSON column as an object. MariaDB keeps JSON as text and some columns come back from the
 * driver as a string (publications.options did, so Instagram options reached the service as
 * text and were refused).
 */
export function jsonObject(value: unknown): Record<string, any> {
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return {}; }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, any>) : {};
}

/** A login in progress, as the service reports it. `result` only on "connected". */
export interface ServiceLogin {
  loginId: string;
  platform: "instagram" | "tiktok";
  state: "waiting" | "needs_code" | "connected" | "failed" | "timeout";
  kind?: "two_factor" | "challenge" | "live_view";
  via?: "sms" | "email" | "totp";
  viewUrl?: string;
  message?: string;
  result?: { settings?: Record<string, unknown>; account?: Record<string, unknown>; username?: string; fullName?: string; userId?: string };
}

/** One publish attempt. */
export interface ServicePublishResult {
  outcome: "published" | "failed" | "uncertain" | "account" | "retry";
  accountStatus?: "needs_login" | "restricted" | null;
  errorClass?: string;
  message?: string;
  retryable?: boolean;
  result?: { id: string; code?: string; url: string };
  settings?: Record<string, unknown> | null;
}
