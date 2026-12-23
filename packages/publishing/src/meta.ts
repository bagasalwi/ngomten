/**
 * Instagram through Meta's official API (Content Publishing, Facebook Login variant, graph.facebook.com).
 * An Instagram account connected with a Meta token publishes from here instead of the session-based
 * social service. Every call carries a Page access token; it is never logged, returned or stored in
 * plain view (errors are masked before they leave this module).
 */
import type { ServicePublishResult } from "./service";

type Env = Record<string, string | undefined>;

export const META_GRAPH_DEFAULT_VERSION = "v25.0";
export const META_REQUIRED_SCOPES = ["instagram_basic", "instagram_content_publish", "pages_show_list", "pages_read_engagement"];
const CALL_TIMEOUT_MS = 30_000;

export interface MetaDeps {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  env?: Env;
  /** How long one call may take (30 s; longer where Meta downloads a file before it answers). */
  callTimeoutMs?: number;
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
export function masked(value: unknown, token: string): unknown {
  if (typeof value === "string") return token && value.includes(token) ? value.split(token).join("***") : value;
  if (Array.isArray(value)) return value.map((item) => masked(item, token));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, key === "access_token" ? "***" : masked(item, token)]));
  }
  return value;
}

/** A file sent inside a call (multipart), with the name Meta sees. */
export interface MetaFile { blob: Blob; name: string }
/** `host`: graph-video.facebook.com for a Page's long videos. */
export function metaGraph(token: string, deps: MetaDeps = {}, host = "graph.facebook.com") {
  const doFetch = deps.fetch ?? fetch;
  const base = `https://${host}/${metaGraphVersion(deps.env ?? process.env)}`;
  const timeoutMs = deps.callTimeoutMs ?? CALL_TIMEOUT_MS;
  async function call<T>(method: "GET" | "POST", path: string, params: Record<string, string> = {}, files?: Record<string, MetaFile>): Promise<T> {
    const url = new URL(`${base}${path.startsWith("/") ? path : `/${path}`}`);
    let init: RequestInit = { method, signal: AbortSignal.timeout(timeoutMs) };
    if (method === "GET") {
      for (const [key, value] of Object.entries({ ...params, access_token: token })) url.searchParams.set(key, value);
    } else if (files) {
      const form = new FormData();
      for (const [key, value] of Object.entries({ ...params, access_token: token })) form.append(key, value);
      for (const [key, file] of Object.entries(files)) form.append(key, new File([file.blob], file.name, { type: file.blob.type }));
      init = { ...init, body: form };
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
    post: <T>(path: string, params: Record<string, string>, files?: Record<string, MetaFile>) => call<T>("POST", path, params, files),
  };
}

export interface MetaInstagramChoice { igUserId: string; username: string; pageId: string; pageName: string; pageAccessToken: string }
export interface MetaTokenReport {
  expiresAt: Date | null; scopes: string[]; missingScopes: string[]; accounts: MetaInstagramChoice[];
  /** Pages the token reaches that have no linked Instagram account (names), for "Halaman X belum terhubung". */
  pagesWithoutInstagram: string[];
  /** Meta answered which permissions the token has (debug_token can fail; then nothing is "missing"). */
  scopesKnown: boolean;
}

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
  const pagesWithoutInstagram = (pages.data || []).filter((page) => page && !page.instagram_business_account?.id).map((page) => String(page.name || page.id || "")).filter(Boolean);
  return { expiresAt, scopes, missingScopes, accounts, pagesWithoutInstagram, scopesKnown: scopes.length > 0 };
}

/** What a stored or found Page token may do and when it ends; null when Meta would not say. */
export async function inspectPageToken(token: string, deps: MetaDeps = {}): Promise<{ expiresAt: Date | null; scopes: string[]; allows: (scope: string, pageId: string) => boolean } | null> {
  try {
    const { data } = await metaGraph(token, deps).get<{ data?: { expires_at?: number; scopes?: string[]; granular_scopes?: Array<{ scope?: string; target_ids?: string[] }> } }>("/debug_token", { input_token: token });
    const scopes = Array.isArray(data?.scopes) ? data!.scopes.map(String) : [];
    return {
      expiresAt: expiryFrom(data?.expires_at), scopes,
      // A permission can be given for some Pages only: then it names them.
      allows: (scope, pageId) => {
        const targets = data?.granular_scopes?.find((item) => item.scope === scope)?.target_ids;
        return scopes.includes(scope) && (!targets?.length || targets.map(String).includes(pageId));
      },
    };
  } catch {
    return null;
  }
}

/** When a token ends: a date, null when it does not expire, undefined when Meta would not say. */
export async function metaTokenExpiry(token: string, deps: MetaDeps = {}): Promise<Date | null | undefined> {
  try {
    const debug = await metaGraph(token, deps).get<{ data?: { expires_at?: number } }>("/debug_token", { input_token: token });
    return expiryFrom(debug.data?.expires_at);
  } catch {
    return undefined;
  }
}

// --- publishing -------------------------------------------------------------------------------
export type MetaKind = "photo" | "carousel" | "video" | "reels" | "story";
export interface MetaMedia { url: string; type: "image" | "video" }
export interface MetaPublishInput { kind: MetaKind; media: MetaMedia[]; caption: string; collaborators: string[] }
export type MetaPublishResult = ServicePublishResult & { storyUnsupported?: boolean; graphError?: unknown };

export const META_COPY = {
  tokenEnded: "Token Meta kedaluwarsa atau dicabut. Hubungkan ulang dengan token baru.",
  quota: "Kuota API Instagram 24 jam habis; dicoba lagi otomatis.",
  storyBusiness: "Story lewat API hanya untuk akun Instagram Business. Ubah jenis akun di aplikasi Instagram (Pengaturan → Jenis akun).",
  skipped: "Musik/Facebook dilewati: tidak tersedia lewat token Meta.",
  unreachable: "Instagram (API Meta) tidak bisa dihubungi; dicoba lagi otomatis.",
  unclear: "Instagram tidak menjawab jelas setelah perintah tayang. Cek profil sebelum mencoba lagi.",
  stuck: "Instagram belum selesai memproses media; belum ada yang tayang. Coba lagi.",
};

/** A container Meta could not process (ERROR/EXPIRED) or did not finish in time: nothing was posted. */
class ContainerProblem extends Error {}

const RATE_LIMIT_CODES = new Set([4, 17, 32, 613]);
const PUBLISHING_LIMIT_SUBCODE = 2207042;

export function classifyMetaError(error: unknown, kind: MetaKind, publishSent: boolean): MetaPublishResult {
  const graphError = error instanceof MetaGraphError ? error.body : undefined;
  const withGraph = (result: MetaPublishResult): MetaPublishResult => (graphError === undefined ? result : { ...result, graphError });
  if (publishSent) return withGraph({ outcome: "uncertain", message: META_COPY.unclear });
  if (error instanceof ContainerProblem) return { outcome: "failed", message: error.message };
  if (error instanceof MetaNetworkError) return { outcome: "retry", message: META_COPY.unreachable };
  if (error instanceof MetaGraphError) {
    if (error.code === 190 || (error.type === "OAuthException" && error.code === 102)) {
      return withGraph({ outcome: "account", accountStatus: "needs_login", message: META_COPY.tokenEnded });
    }
    if (RATE_LIMIT_CODES.has(error.code) || error.subcode === PUBLISHING_LIMIT_SUBCODE) return withGraph({ outcome: "retry", message: META_COPY.quota });
    if (kind === "story" && /business/i.test(`${error.message} ${error.userMessage || ""}`)) {
      return withGraph({ outcome: "failed", storyUnsupported: true, message: META_COPY.storyBusiness });
    }
    return withGraph({ outcome: "failed", message: `Instagram menolak post ini: ${error.userMessage || error.message}` });
  }
  return { outcome: "failed", message: `Post belum bisa disiapkan untuk Instagram: ${error instanceof Error ? error.message : String(error)}` };
}

const normaliseUsername = (name: string) => String(name || "").trim().replace(/^@/, "").toLowerCase();

/**
 * One post through Meta's container flow: create the container(s), wait until Meta has fetched and
 * processed the media (FINISHED), publish, then read the permalink. Never throws: every outcome is a
 * MetaPublishResult. Anything that goes wrong after media_publish was sent is "uncertain".
 */
export async function publishWithMeta(secret: MetaSecret, input: MetaPublishInput, deps: MetaDeps & { pollTimeoutMs?: number } = {}): Promise<MetaPublishResult> {
  const env = deps.env ?? process.env;
  const graph = metaGraph(secret.pageAccessToken, { ...deps, env: { ...env, META_GRAPH_API_VERSION: env.META_GRAPH_API_VERSION || secret.graphVersion } });
  const now = deps.now ?? (() => new Date());
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const timeoutMs = deps.pollTimeoutMs ?? 900_000;
  const intervalMs = input.media.every((item) => item.type === "image") ? 5_000 : 10_000;
  const ig = `/${secret.igUserId}`;
  const collaborators = [...new Set(input.collaborators.map(normaliseUsername).filter(Boolean))];
  const feed = (params: Record<string, string>) => ({
    ...params,
    caption: input.caption,
    ...(collaborators.length ? { collaborators: JSON.stringify(collaborators) } : {}),
  });
  const create = async (params: Record<string, string>) => (await graph.post<{ id: string }>(`${ig}/media`, params)).id;
  const ready = async (id: string) => {
    const deadline = now().getTime() + timeoutMs;
    for (;;) {
      const state = await graph.get<{ status_code?: string; status?: string }>(`/${id}`, { fields: "status_code,status" });
      if (state.status_code === "FINISHED") return;
      if (state.status_code === "ERROR" || state.status_code === "EXPIRED") {
        throw new ContainerProblem(`Instagram gagal memproses media: ${state.status || state.status_code}`);
      }
      if (now().getTime() + intervalMs > deadline) throw new ContainerProblem(META_COPY.stuck);
      await sleep(intervalMs);
    }
  };
  const mediaParam = (item: MetaMedia): Record<string, string> => (item.type === "image" ? { image_url: item.url } : { video_url: item.url });

  let publishSent = false;
  try {
    if (!input.media.length) throw new ContainerProblem("Tidak ada media untuk dikirim.");
    let containerId: string;
    if (input.kind === "carousel") {
      const children: string[] = [];
      for (const item of input.media) {
        children.push(await create(item.type === "image" ? { is_carousel_item: "true", image_url: item.url } : { is_carousel_item: "true", media_type: "VIDEO", video_url: item.url }));
      }
      for (const child of children) await ready(child);
      containerId = await create(feed({ media_type: "CAROUSEL", children: children.join(",") }));
    } else if (input.kind === "story") {
      containerId = await create({ media_type: "STORIES", ...mediaParam(input.media[0]) });
    } else if (input.kind === "reels" || input.kind === "video" || input.media[0].type === "video") {
      containerId = await create(feed({ media_type: "REELS", video_url: input.media[0].url, share_to_feed: "true" }));
    } else {
      containerId = await create(feed({ image_url: input.media[0].url }));
    }
    await ready(containerId);
    publishSent = true;
    const published = await graph.post<{ id: string }>(`${ig}/media_publish`, { creation_id: containerId });
    let link: { permalink?: string; shortcode?: string } = {};
    try {
      link = await graph.get(`/${published.id}`, { fields: "permalink,shortcode" });
    } catch { /* published either way: the link is only for display */ }
    return { outcome: "published", result: { id: String(published.id), code: link.shortcode, url: link.permalink || "" } };
  } catch (error) {
    return classifyMetaError(error, input.kind, publishSent);
  }
}

/** API posts used in Meta's rolling 24 hours, and the limit (usually 100). */
export async function metaQuota(secret: MetaSecret, deps: MetaDeps = {}): Promise<{ used: number; limit: number }> {
  const env = deps.env ?? process.env;
  const graph = metaGraph(secret.pageAccessToken, { ...deps, env: { ...env, META_GRAPH_API_VERSION: env.META_GRAPH_API_VERSION || secret.graphVersion } });
  const answer = await graph.get<{ data?: Array<{ quota_usage?: number; config?: { quota_total?: number } }> }>(`/${secret.igUserId}/content_publishing_limit`, { fields: "config,quota_usage" });
  const row = answer.data?.[0] || {};
  return { used: Number(row.quota_usage ?? 0), limit: Number(row.config?.quota_total ?? 100) };
}
