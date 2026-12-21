/**
 * Instagram through Meta's official API (Content Publishing, Facebook Login variant, graph.facebook.com).
 * An Instagram account connected with a Meta token publishes from here instead of the session-based
 * social service. Every call carries a Page access token; it is never logged, returned or stored in
 * plain view (errors are masked before they leave this module).
 */
type Env = Record<string, string | undefined>;

export const META_GRAPH_DEFAULT_VERSION = "v25.0";
export const META_REQUIRED_SCOPES = ["instagram_basic", "instagram_content_publish", "pages_show_list", "pages_read_engagement"];
const CALL_TIMEOUT_MS = 30_000;

export interface MetaDeps {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  env?: Env;
}

export class MetaGraphError extends Error {
  constructor(message: string, readonly code: number, readonly subcode: number | null, readonly type: string | null, readonly httpStatus: number, readonly body: unknown, readonly userMessage: string | null = null) {
    super(message);
  }
}
export class MetaNetworkError extends Error {}

export interface MetaSecret { method: "meta_token"; pageAccessToken: string; pageId: string; igUserId: string; graphVersion: string }

export function isMetaSecret(value: unknown): value is MetaSecret {
  const v = value as Record<string, unknown> | null;
  return Boolean(v && v.method === "meta_token" && typeof v.pageAccessToken === "string" && typeof v.igUserId === "string");
}

/** A pasted token: surrounding space, a "Bearer " prefix and any line breaks or spaces inside removed. */
export function cleanMetaToken(raw: string): string {
  return String(raw || "").trim().replace(/^bearer\s+/i, "").replace(/\s+/g, "");
}

export const metaGraphVersion = (env: Env = process.env) => (env.META_GRAPH_API_VERSION || "").trim() || META_GRAPH_DEFAULT_VERSION;

/** A copy of a Graph answer with the token and every access_token field replaced by "***". */
function masked(value: unknown, token: string): unknown {
  if (typeof value === "string") return token && value.includes(token) ? value.split(token).join("***") : value;
  if (Array.isArray(value)) return value.map((item) => masked(item, token));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === "access_token" ? "***" : masked(item, token)]));
  }
  return value;
}

export function metaGraph(token: string, deps: MetaDeps = {}) {
  const doFetch = deps.fetch ?? fetch;
  const base = `https://graph.facebook.com/${metaGraphVersion(deps.env ?? process.env)}`;
  async function call<T>(method: "GET" | "POST", path: string, params: Record<string, string> = {}): Promise<T> {
    const url = new URL(`${base}${path.startsWith("/") ? path : `/${path}`}`);
    let init: RequestInit = { method, signal: AbortSignal.timeout(CALL_TIMEOUT_MS) };
    if (method === "GET") {
      for (const [key, value] of Object.entries({ ...params, access_token: token })) url.searchParams.set(key, value);
    } else {
      init = { ...init, headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ ...params, access_token: token }).toString() };
    }
    let response: Response;
    try {
      response = await doFetch(url.toString(), init);
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      throw new MetaNetworkError(`Meta tidak bisa dihubungi (${String(masked(text, token))}).`);
    }
    let body: any = null;
    try { body = await response.json(); } catch { body = null; }
    if (!response.ok || body?.error) {
      const error = body?.error || {};
      const clean = masked(body, token);
      const message = String(masked(String(error.message || `Graph API HTTP ${response.status}`), token));
      const userMessage = error.error_user_msg ? String(masked(String(error.error_user_msg), token)) : null;
      throw new MetaGraphError(message, Number(error.code ?? -1), error.error_subcode != null ? Number(error.error_subcode) : null, error.type ? String(error.type) : null, response.status, clean, userMessage);
    }
    return body as T;
  }
  return {
    get: <T>(path: string, params?: Record<string, string>) => call<T>("GET", path, params),
    post: <T>(path: string, params: Record<string, string>) => call<T>("POST", path, params),
  };
}

export interface MetaInstagramChoice { igUserId: string; username: string; pageId: string; pageName: string; pageAccessToken: string }
export interface MetaTokenReport { expiresAt: Date | null; scopes: string[]; missingScopes: string[]; accounts: MetaInstagramChoice[] }

const expiryFrom = (value: unknown): Date | null => {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null;
};

/** What a pasted user token reaches: its expiry and scopes, and the Pages with a linked Instagram account. */
export async function inspectMetaToken(token: string, deps: MetaDeps = {}): Promise<MetaTokenReport> {
  const graph = metaGraph(token, deps);
  let expiresAt: Date | null = null;
  let scopes: string[] = [];
  try {
    const debug = await graph.get<{ data?: { expires_at?: number; scopes?: string[] } }>("/debug_token", { input_token: token });
    expiresAt = expiryFrom(debug.data?.expires_at);
    scopes = Array.isArray(debug.data?.scopes) ? debug.data!.scopes.map(String) : [];
  } catch (error) {
    if (error instanceof MetaNetworkError) throw error;
  }
  const pages = await graph.get<{ data?: any[] }>("/me/accounts", { fields: "id,name,access_token,instagram_business_account{id,username}", limit: "100" });
  const accounts: MetaInstagramChoice[] = (pages.data || [])
    .filter((page) => page?.instagram_business_account?.id && page.access_token)
    .map((page) => ({
      igUserId: String(page.instagram_business_account.id),
      username: String(page.instagram_business_account.username || ""),
      pageId: String(page.id),
      pageName: String(page.name || ""),
      pageAccessToken: String(page.access_token),
    }));
  const missingScopes = scopes.length ? META_REQUIRED_SCOPES.filter((scope) => !scopes.includes(scope)) : [];
  return { expiresAt, scopes, missingScopes, accounts };
}

/** When one token stops working; null when it does not expire or Meta would not say. */
export async function metaTokenExpiry(token: string, deps: MetaDeps = {}): Promise<Date | null> {
  try {
    const debug = await metaGraph(token, deps).get<{ data?: { expires_at?: number } }>("/debug_token", { input_token: token });
    return expiryFrom(debug.data?.expires_at);
  } catch {
    return null;
  }
}
