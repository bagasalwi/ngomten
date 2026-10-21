/**
 * Source monitors: turn a watched channel, feed or account into a list of feed items.
 * Everything here is free of database access; network and process access are injected
 * so the parsing and planning rules can be tested with fixtures.
 */
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { parseVideoLink } from "@mokusocial/shared";

export type MonitorKind = "youtube" | "rss" | "x" | "tiktok";
export const MONITOR_KINDS: MonitorKind[] = ["youtube", "rss", "x", "tiktok"];

export const MIN_INTERVAL_MINUTES = 15;
export const MAX_INTERVAL_MINUTES = 24 * 60;
export const DEFAULT_MAX_PER_RUN = 3;
export const MAX_PER_RUN_LIMIT = 10;
/** "Ambil 3 terbaru sekarang" never takes more than this on the first run. */
export const BACKFILL_LIMIT = 3;
/** Draft sumber: a new source lists its newest items right away; one check lists at most this many. */
export const INBOX_BACKFILL = 10;
export const INBOX_RUN_LIMIT = 30;

export interface MonitorOptions {
  maxPerRun: number;
  /** First run creates the newest items instead of only marking them as seen. */
  backfill?: boolean;
  /** Editorial context attached to every created content. */
  context?: string;
  /** YouTube: only Shorts (uploads playlist UUSH…). */
  shortsOnly?: boolean;
  /** X: also take replies (threads) and reposts. */
  includeReplies?: boolean;
  /** YouTube: resolved UC… channel id, cached after the first lookup. */
  channelId?: string;
  /** Outputs created with every new content, like "Buat juga" ({ format, templateId }). */
  outputs?: MonitorOutputRequest[];
  /** Only items whose title or summary has one of these words become content (lowercase). */
  keywords?: string[];
  /**
   * Make content from every new item right away (the old behaviour). Otherwise new items wait in
   * Draft sumber until a person picks them: no content and no AI caption before that.
   */
  autoContent?: boolean;
}

/** New items go to Draft sumber unless the source makes content right away. */
export const isInboxMonitor = (options: Pick<MonitorOptions, "autoContent"> | null | undefined) => options?.autoContent !== true;

export const MAX_MONITOR_KEYWORDS = 40;

/** Keywords from a list or a comma/newline separated text: trimmed, lowercase, unique, 2–40 chars. */
export function normalizeMonitorKeywords(raw: unknown): string[] {
  const parts = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,\n;]/) : [];
  const keywords: string[] = [];
  for (const part of parts) {
    const keyword = String(part ?? "").trim().toLowerCase().replace(/\s+/g, " ");
    if (keyword.length < 2 || keyword.length > 40 || keywords.includes(keyword)) continue;
    keywords.push(keyword);
    if (keywords.length >= MAX_MONITOR_KEYWORDS) break;
  }
  return keywords;
}

/**
 * Does the item mention a keyword? A keyword must start a word ("game" matches "games" and
 * "gameplay", not "endgame"); title and summary are searched, case-insensitively.
 */
export function matchesMonitorKeywords(item: Pick<FeedItem, "title" | "summary">, keywords: string[] | undefined): boolean {
  if (!keywords?.length) return true;
  const text = `${item.title || ""} ${item.summary || ""}`.toLowerCase();
  return keywords.some((keyword) => new RegExp(`(^|[^\\p{L}\\p{N}])${keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u").test(text));
}

export interface MonitorOutputRequest {
  format: "video" | "carousel" | "single";
  templateId: string;
}

/** Keep well-formed, one-per-format output requests (template fit is checked by the web API). */
export function normalizeMonitorOutputs(raw: unknown): MonitorOutputRequest[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const outputs: MonitorOutputRequest[] = [];
  for (const item of raw.slice(0, 3)) {
    const format = (item as any)?.format, templateId = (item as any)?.templateId;
    if (!["video", "carousel", "single"].includes(format) || seen.has(format)) continue;
    if (typeof templateId !== "string" || !/^tmpl_[a-z0-9_]{2,100}$/.test(templateId)) continue;
    seen.add(format);
    outputs.push({ format, templateId });
  }
  return outputs;
}

export interface FeedItem {
  /** Stable per-source identity used to remember what was seen (≤ 255 chars). */
  key: string;
  url?: string;
  title: string;
  summary?: string;
  publishedAt?: Date;
}

export interface ParsedFeed {
  title?: string;
  /** Feed-level author (YouTube: the channel name). */
  author?: string;
  items: FeedItem[];
}

export class MonitorInputError extends Error {}

// ---------------------------------------------------------------------------
// Targets and options

const YT_CHANNEL_ID = /^UC[a-zA-Z0-9_-]{22}$/;
const YT_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);
const X_HOSTS = new Set(["x.com", "www.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com"]);
const TIKTOK_HOSTS = new Set(["tiktok.com", "www.tiktok.com", "m.tiktok.com"]);

function parseUrl(value: string): URL | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return ["http:", "https:"].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

/** Normalizes what the editor typed into the stored `target`. Throws MonitorInputError in Indonesian. */
export function normalizeMonitorTarget(kind: string, raw: unknown): string {
  const input = typeof raw === "string" ? raw.trim() : "";
  if (!input) throw new MonitorInputError("Target sumber wajib diisi.");
  if (input.length > 1024) throw new MonitorInputError("Target sumber terlalu panjang.");

  if (kind === "youtube") {
    if (YT_CHANNEL_ID.test(input)) return input;
    if (/^@[\w.-]{3,100}$/.test(input)) return input;
    const url = /youtube\.com/i.test(input) ? parseUrl(input) : null;
    if (url && YT_HOSTS.has(url.hostname.toLowerCase())) {
      const [first, second] = url.pathname.split("/").filter(Boolean);
      if (first?.startsWith("@") && /^@[\w.-]{3,100}$/.test(first)) return first;
      if (first === "channel" && second && YT_CHANNEL_ID.test(second)) return second;
      if ((first === "c" || first === "user") && second && /^[\w.-]{1,100}$/.test(second)) return `https://www.youtube.com/${first}/${second}`;
    }
    throw new MonitorInputError("Masukkan handle (@nama), link channel, atau ID channel YouTube (UC…).");
  }

  if (kind === "x") {
    let handle = input.replace(/^@/, "");
    const url = /(?:x|twitter)\.com/i.test(input) ? parseUrl(input) : null;
    if (url && X_HOSTS.has(url.hostname.toLowerCase())) handle = url.pathname.split("/").filter(Boolean)[0] || "";
    if (!/^[A-Za-z0-9_]{1,15}$/.test(handle) || ["home", "i", "search", "explore", "intent"].includes(handle.toLowerCase())) {
      throw new MonitorInputError("Masukkan username X (@nama) atau link profil X.");
    }
    return handle;
  }

  if (kind === "tiktok") {
    let handle = input;
    const url = /tiktok\.com/i.test(input) ? parseUrl(input) : null;
    if (url && TIKTOK_HOSTS.has(url.hostname.toLowerCase())) handle = url.pathname.split("/").filter(Boolean)[0] || "";
    handle = handle.replace(/^@/, "");
    if (!/^[A-Za-z0-9_.]{2,24}$/.test(handle)) throw new MonitorInputError("Masukkan username TikTok (@nama) atau link profil TikTok.");
    return handle;
  }

  if (kind === "rss") {
    const url = parseUrl(input);
    if (!url || url.username || url.password) throw new MonitorInputError("Masukkan URL feed RSS/Atom yang valid (https://…).");
    return url.toString();
  }

  throw new MonitorInputError("Jenis sumber tidak dikenal.");
}

export function normalizeMonitorOptions(raw: unknown, kind: string): MonitorOptions {
  const value = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const maxPerRun = Math.round(Number(value.maxPerRun));
  const context = typeof value.context === "string" ? value.context.trim().slice(0, 2000) : "";
  return {
    maxPerRun: Number.isFinite(maxPerRun) && maxPerRun >= 1 ? Math.min(maxPerRun, MAX_PER_RUN_LIMIT) : DEFAULT_MAX_PER_RUN,
    ...(value.backfill === true ? { backfill: true } : {}),
    ...(context ? { context } : {}),
    ...(kind === "youtube" && value.shortsOnly === true ? { shortsOnly: true } : {}),
    ...(kind === "x" && value.includeReplies === true ? { includeReplies: true } : {}),
    ...(kind === "youtube" && typeof value.channelId === "string" && YT_CHANNEL_ID.test(value.channelId) ? { channelId: value.channelId } : {}),
    ...(normalizeMonitorOutputs(value.outputs).length ? { outputs: normalizeMonitorOutputs(value.outputs) } : {}),
    ...(normalizeMonitorKeywords(value.keywords).length ? { keywords: normalizeMonitorKeywords(value.keywords) } : {}),
    ...(value.autoContent === true ? { autoContent: true } : {}),
  };
}

export function normalizeIntervalMinutes(raw: unknown): number {
  const minutes = Math.round(Number(raw));
  if (!Number.isFinite(minutes)) return 60;
  return Math.min(MAX_INTERVAL_MINUTES, Math.max(MIN_INTERVAL_MINUTES, minutes));
}

export function defaultMonitorLabel(kind: string, target: string): string {
  if (kind === "x" || kind === "tiktok") return `@${target}`;
  if (kind === "rss") {
    try { return new URL(target).hostname.replace(/^www\./, ""); } catch { return target; }
  }
  return target.startsWith("https://") ? target.replace(/^https:\/\/www\.youtube\.com\//, "") : target;
}

// ---------------------------------------------------------------------------
// Minimal XML feed parsing (RSS 2.0, RSS 1.0/RDF, Atom, YouTube Atom)

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code = entity[1].toLowerCase() === "x" ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    }
    return ENTITIES[entity.toLowerCase()] ?? match;
  });
}

/** Strips markup from an HTML fragment (feed summaries) into plain text. */
export function htmlToText(value: string): string {
  return decodeEntities(
    value
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<br\s*\/?>|<\/p>|<\/li>|<\/h\d>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  ).replace(/[ \t\f\v ]+/g, " ").replace(/\s*\n\s*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

class XmlDoc {
  private cdata: string[] = [];
  readonly text: string;

  constructor(xml: string) {
    // CDATA bodies may contain markup that looks like tags; park them before scanning.
    this.text = xml
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, body: string) => `\u0000${this.cdata.push(body) - 1}\u0000`);
  }

  /** Inner text of a fragment: CDATA restored verbatim, everything else entity-decoded. */
  value(fragment: string): string {
    return fragment
      .split(/(\u0000\d+\u0000)/)
      .map((part) => /^\u0000\d+\u0000$/.test(part) ? this.cdata[Number(part.slice(1, -1))] : decodeEntities(part))
      .join("")
      .trim();
  }

  blocks(source: string, tag: string): string[] {
    const pattern = new RegExp(`<${escapeRegExp(tag)}(?:\\s[^>]*)?>([\\s\\S]*?)</${escapeRegExp(tag)}>`, "gi");
    return [...source.matchAll(pattern)].map((match) => match[1]);
  }

  first(source: string, tag: string): string | undefined {
    const block = this.blocks(source, tag)[0];
    return block === undefined ? undefined : this.value(block);
  }

  tags(source: string, tag: string): string[] {
    return [...source.matchAll(new RegExp(`<${escapeRegExp(tag)}\\b[^>]*>`, "gi"))].map((match) => match[0]);
  }
}

function attr(tag: string, name: string): string | undefined {
  const match = tag.match(new RegExp(`\\s${escapeRegExp(name)}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i"));
  return match ? decodeEntities(match[2] ?? match[3] ?? "").trim() : undefined;
}

function parseDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const time = Date.parse(value.trim());
  return Number.isFinite(time) ? new Date(time) : undefined;
}

function stableKey(value: string): string {
  return value.length <= 255 ? value : `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

function cleanUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const url = parseUrl(value.trim());
  return url && /^https?:\/\//i.test(value.trim()) ? url.toString() : undefined;
}

/** Parses RSS 2.0, RSS 1.0 (RDF) and Atom documents, including YouTube's channel feeds. */
export function parseFeed(xml: string): ParsedFeed {
  if (typeof xml !== "string" || !/<(rss|feed|rdf:RDF)[\s>]/i.test(xml)) {
    throw new Error("Respons bukan feed RSS/Atom yang valid.");
  }
  const doc = new XmlDoc(xml);
  const items: FeedItem[] = [];
  const isAtom = /<feed[\s>]/i.test(doc.text) && !/<rss[\s>]/i.test(doc.text);

  if (isAtom) {
    const head = doc.text.split(/<entry[\s>]/i)[0];
    for (const entry of doc.blocks(doc.text, "entry")) {
      const videoId = doc.first(entry, "yt:videoId");
      const links = doc.tags(entry, "link");
      const alternate = links.find((tag) => (attr(tag, "rel") || "alternate") === "alternate") || links[0];
      const url = cleanUrl(alternate ? attr(alternate, "href") : undefined);
      const title = htmlToText(doc.first(entry, "title") || doc.first(entry, "media:title") || "");
      const summary = htmlToText(doc.first(entry, "media:description") || doc.first(entry, "summary") || doc.first(entry, "content") || "");
      const id = videoId ? `yt:${videoId}` : doc.first(entry, "id") || url || `${title}|${doc.first(entry, "updated") || ""}`;
      if (!id || (!title && !url)) continue;
      items.push({
        key: stableKey(id),
        url,
        title: title || url || "",
        summary: summary || undefined,
        publishedAt: parseDate(doc.first(entry, "published") || doc.first(entry, "updated")),
      });
    }
    const authorBlock = doc.blocks(head, "author")[0];
    return {
      title: htmlToText(doc.first(head, "title") || "") || undefined,
      author: authorBlock ? htmlToText(doc.first(authorBlock, "name") || "") || undefined : undefined,
      items,
    };
  }

  const channel = doc.blocks(doc.text, "channel")[0] ?? doc.text;
  for (const item of doc.blocks(doc.text, "item")) {
    const link = doc.first(item, "link") || doc.tags(item, "atom:link").map((tag) => attr(tag, "href")).find(Boolean);
    const guid = doc.first(item, "guid");
    const url = cleanUrl(link) || cleanUrl(guid);
    const title = htmlToText(doc.first(item, "title") || "");
    const summary = htmlToText(doc.first(item, "description") || doc.first(item, "content:encoded") || "");
    const id = guid || url || `${title}|${doc.first(item, "pubDate") || ""}`;
    if (!id || (!title && !url && !summary)) continue;
    items.push({
      key: stableKey(id),
      url,
      title: title || summary.split("\n")[0].slice(0, 200) || url || "",
      summary: summary || undefined,
      publishedAt: parseDate(doc.first(item, "pubDate") || doc.first(item, "dc:date") || doc.first(item, "published")),
    });
  }
  const channelHead = channel.split(/<item[\s>]/i)[0];
  return { title: htmlToText(doc.first(channelHead, "title") || "") || undefined, items };
}

// ---------------------------------------------------------------------------
// YouTube

export function youtubeFeedUrl(channelId: string, shortsOnly = false): string {
  if (!YT_CHANNEL_ID.test(channelId)) throw new Error("ID channel YouTube tidak valid.");
  // UUSH… is the channel's Shorts-only uploads playlist; it has its own public feed.
  return shortsOnly
    ? `https://www.youtube.com/feeds/videos.xml?playlist_id=UUSH${channelId.slice(2)}`
    : `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
}

/** Reads the channel id from a channel page (canonical link or the page's metadata JSON). */
export function extractYoutubeChannelId(html: string): string | undefined {
  return html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{22})"/)?.[1]
    || html.match(/"externalId"\s*:\s*"(UC[a-zA-Z0-9_-]{22})"/)?.[1]
    || html.match(/<meta itemprop="(?:channelId|identifier)" content="(UC[a-zA-Z0-9_-]{22})"/)?.[1];
}

export function youtubeChannelPageUrl(target: string): string {
  if (YT_CHANNEL_ID.test(target)) return `https://www.youtube.com/channel/${target}`;
  if (target.startsWith("@")) return `https://www.youtube.com/${target}`;
  return target;
}

// ---------------------------------------------------------------------------
// X (via the public FxTwitter API the importer already relies on)

export function xStatusesUrl(handle: string): string {
  return `https://api.fxtwitter.com/2/profile/${encodeURIComponent(handle)}/statuses`;
}

export function parseFxProfileStatuses(payload: any, handle: string, includeReplies = false): FeedItem[] {
  if (!payload || !Array.isArray(payload.results)) {
    throw new Error(payload?.message ? `X: ${payload.message}` : "Respons timeline X tidak dikenali.");
  }
  const owner = handle.toLowerCase();
  const items: FeedItem[] = [];
  for (const status of payload.results) {
    const id = typeof status?.id === "string" && /^\d+$/.test(status.id) ? status.id : undefined;
    const author = String(status?.author?.screen_name || "");
    if (!id || !author) continue;
    const isRepost = Boolean(status.reposted_by) || author.toLowerCase() !== owner;
    const isReply = Boolean(status.replying_to);
    if (!includeReplies && (isRepost || isReply)) continue;
    const text = typeof status.text === "string" ? status.text.trim() : "";
    const timestamp = Number(status.created_timestamp);
    items.push({
      key: `x:${id}`,
      url: `https://x.com/${author}/status/${id}`,
      title: text.split("\n")[0].trim().slice(0, 200) || `Post @${author}`,
      summary: text || undefined,
      publishedAt: Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp * 1000) : parseDate(status.created_at),
    });
  }
  return items;
}

// ---------------------------------------------------------------------------
// TikTok (yt-dlp flat playlist of the profile)

export function tiktokProfileUrl(handle: string): string {
  return `https://www.tiktok.com/@${handle}`;
}

export function tiktokYtDlpArgs(handle: string, limit = 15): string[] {
  return ["--ignore-config", "--no-warnings", "--flat-playlist", "--playlist-end", String(limit), "--dump-single-json", tiktokProfileUrl(handle)];
}

export function parseYtDlpFlatPlaylist(payload: any): FeedItem[] {
  if (!payload || !Array.isArray(payload.entries)) throw new Error("Daftar video TikTok tidak dapat dibaca.");
  const items: FeedItem[] = [];
  for (const entry of payload.entries) {
    const id = typeof entry?.id === "string" && /^\d+$/.test(entry.id) ? entry.id : undefined;
    const url = cleanUrl(entry?.url);
    if (!id || !url) continue;
    const timestamp = Number(entry.timestamp);
    items.push({
      key: `tiktok:${id}`,
      url,
      title: typeof entry.title === "string" && entry.title.trim() ? entry.title.trim().slice(0, 200) : `TikTok ${id}`,
      summary: typeof entry.description === "string" ? entry.description.trim() || undefined : undefined,
      publishedAt: Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp * 1000) : undefined,
    });
  }
  return items;
}

/**
 * TikTok profiles need a 2025+ yt-dlp (the server's 2024.04.09 build fails to parse the
 * profile page). Ops turn the kind on with SOURCE_MONITOR_TIKTOK=1 after upgrading yt-dlp.
 */
export function isTiktokMonitoringEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.SOURCE_MONITOR_TIKTOK === "1" || env.SOURCE_MONITOR_TIKTOK === "true";
}

/** yt-dlp builds that can list TikTok profiles (2025+). The 2024 builds fail with a JSON error. */
export function ytDlpSupportsTiktokProfiles(version: string): boolean {
  const match = version.trim().match(/^(\d{4})\.(\d{2})\.(\d{2})/);
  return Boolean(match && Number(match[1]) >= 2025);
}

// ---------------------------------------------------------------------------
// Network access (injected)

export interface MonitorFetchDeps {
  fetch: typeof fetch;
  /** Runs yt-dlp with the given args and resolves its stdout. */
  runYtDlp?: (args: string[]) => Promise<string>;
  /** DNS resolver for the private-address guard; tests pass a stub. */
  resolveHost?: (host: string) => Promise<string[]>;
}

export interface MonitorLike {
  kind: string;
  target: string;
  options: Record<string, any> | null;
}

const USER_AGENT = "Mozilla/5.0 (compatible; Mokusocial source monitor; +https://mokultur.com)";
// Some feeds carry whole articles (PC Gamer: about 3.3 MB for 50 items).
const MAX_FEED_BYTES = 8 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 20_000;

function isPrivateAddress(address: string): boolean {
  const v4 = address.startsWith("::ffff:") ? address.slice(7) : address;
  if (isIP(v4) === 4) {
    const [a, b] = v4.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v6 = address.toLowerCase();
  return v6 === "::1" || v6 === "::" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80");
}

/** Feed URLs come from editors; refuse loopback/private targets so the worker cannot be pointed inward. */
export async function assertPublicUrl(rawUrl: string, resolveHost?: (host: string) => Promise<string[]>): Promise<URL> {
  const url = parseUrl(rawUrl);
  if (!url || url.username || url.password) throw new MonitorInputError("URL feed tidak valid.");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new MonitorInputError("URL feed harus alamat publik.");
  }
  const addresses = isIP(host)
    ? [host]
    : await (resolveHost ?? (async (name: string) => (await lookup(name, { all: true })).map((entry) => entry.address)))(host)
      .catch(() => { throw new Error(`Domain ${host} tidak ditemukan.`); });
  if (!addresses.length || addresses.some(isPrivateAddress)) throw new MonitorInputError("URL feed harus alamat publik.");
  return url;
}

/** GET with a timeout, a body cap and redirects re-checked against the private-address guard. */
export async function fetchText(rawUrl: string, deps: MonitorFetchDeps, headers: Record<string, string> = {}): Promise<string> {
  let current = rawUrl;
  for (let hop = 0; hop < 4; hop++) {
    const url = await assertPublicUrl(current, deps.resolveHost);
    const response = await deps.fetch(url.toString(), {
      redirect: "manual",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { "User-Agent": USER_AGENT, "Accept-Language": "id,en;q=0.8", ...headers },
    });
    if (response.status >= 300 && response.status < 400 && response.headers.get("location")) {
      current = new URL(response.headers.get("location")!, url).toString();
      continue;
    }
    if (response.status === 404) throw new Error("Sumber tidak ditemukan (404).");
    if (response.status === 403 || response.status === 429) throw new Error(`Sumber menolak permintaan dari server (${response.status}). Coba lagi nanti.`);
    if (!response.ok) throw new Error(`Sumber merespons ${response.status}.`);
    const length = Number(response.headers.get("content-length") || 0);
    if (length > MAX_FEED_BYTES) throw new Error("Feed terlalu besar.");
    const body = await response.text();
    if (body.length > MAX_FEED_BYTES) throw new Error("Feed terlalu besar.");
    return body;
  }
  throw new Error("Terlalu banyak redirect.");
}

export async function resolveYoutubeChannelId(target: string, deps: MonitorFetchDeps): Promise<string> {
  if (YT_CHANNEL_ID.test(target)) return target;
  // SOCS skips the EU consent interstitial, which has no channel metadata.
  const html = await fetchText(youtubeChannelPageUrl(target), deps, { Cookie: "SOCS=CAI" });
  const channelId = extractYoutubeChannelId(html);
  if (!channelId) throw new Error("Channel YouTube tidak ditemukan dari handle/link ini.");
  return channelId;
}

export interface MonitorFetchResult {
  items: FeedItem[];
  feedTitle?: string;
  /** Options learned during the fetch (e.g. a resolved YouTube channel id) to persist. */
  optionsPatch?: Partial<MonitorOptions>;
}

export async function fetchMonitorItems(monitor: MonitorLike, deps: MonitorFetchDeps): Promise<MonitorFetchResult> {
  const options = normalizeMonitorOptions(monitor.options, monitor.kind);
  if (monitor.kind === "youtube") {
    const channelId = options.channelId || await resolveYoutubeChannelId(monitor.target, deps);
    const feed = parseFeed(await fetchText(youtubeFeedUrl(channelId, options.shortsOnly), deps));
    const channelName = feed.author || feed.title;
    return {
      items: feed.items,
      feedTitle: channelName && options.shortsOnly ? `${channelName} · Shorts` : channelName,
      optionsPatch: options.channelId ? undefined : { channelId },
    };
  }
  if (monitor.kind === "rss") {
    const feed = parseFeed(await fetchText(monitor.target, deps));
    return { items: feed.items, feedTitle: feed.title };
  }
  if (monitor.kind === "x") {
    const body = await fetchText(xStatusesUrl(monitor.target), deps, { Accept: "application/json" });
    let payload: unknown;
    try { payload = JSON.parse(body); } catch { throw new Error("Respons timeline X bukan JSON."); }
    return { items: parseFxProfileStatuses(payload, monitor.target, options.includeReplies) };
  }
  if (monitor.kind === "tiktok") {
    if (!deps.runYtDlp) throw new Error("Pemantauan TikTok belum aktif di server ini.");
    const stdout = await deps.runYtDlp(tiktokYtDlpArgs(monitor.target));
    let payload: unknown;
    try { payload = JSON.parse(stdout); } catch { throw new Error("Daftar video TikTok tidak dapat dibaca."); }
    return { items: parseYtDlpFlatPlaylist(payload) };
  }
  throw new Error(`Jenis sumber tidak dikenal: ${monitor.kind}`);
}

// ---------------------------------------------------------------------------
// Run planning

export interface MonitorRunState {
  createdAt: Date;
  initializedAt: Date | null;
  lastSeenAt: Date | null;
  options: Record<string, any> | null;
  kind: string;
}

export interface MonitorRunPlan {
  /** Newest first. The caller creates content until `limit` were created; the rest become "skipped". */
  candidates: FeedItem[];
  limit: number;
  /** Items to remember without creating content (first-run baseline, older than the monitor). */
  seen: FeedItem[];
  lastSeenAt: Date | null;
  initializes: boolean;
}

function newestFirst(items: FeedItem[]): FeedItem[] {
  // Keep feed order for undated items (feeds list newest first).
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const at = a.item.publishedAt?.getTime(), bt = b.item.publishedAt?.getTime();
      if (at !== undefined && bt !== undefined && at !== bt) return bt - at;
      return a.index - b.index;
    })
    .map(({ item }) => item);
}

export function planMonitorRun(state: MonitorRunState, items: FeedItem[], seenKeys: Set<string>): MonitorRunPlan {
  const options = normalizeMonitorOptions(state.options, state.kind);
  const unique = new Map<string, FeedItem>();
  for (const item of items) if (!seenKeys.has(item.key) && !unique.has(item.key)) unique.set(item.key, item);
  // Items without a keyword are only remembered as seen: no content, no AI call.
  const all = newestFirst([...unique.values()]);
  const fresh = all.filter((item) => matchesMonitorKeywords(item, options.keywords));
  const unmatched = all.filter((item) => !matchesMonitorKeywords(item, options.keywords));
  const newestDate = items.reduce<number>((max, item) => Math.max(max, item.publishedAt?.getTime() ?? 0), state.lastSeenAt?.getTime() ?? 0);
  const lastSeenAt = newestDate > 0 ? new Date(newestDate) : null;

  if (!state.initializedAt) {
    // First successful fetch: remember what already exists so the library is not flooded.
    const limit = isInboxMonitor(options) ? INBOX_BACKFILL : options.backfill ? Math.min(options.maxPerRun, BACKFILL_LIMIT) : 0;
    return { candidates: fresh.slice(0, limit), limit, seen: [...fresh.slice(limit), ...unmatched], lastSeenAt, initializes: true };
  }

  const createdAt = state.createdAt.getTime();
  const candidates: FeedItem[] = [];
  const seen: FeedItem[] = [...unmatched];
  for (const item of fresh) {
    if (item.publishedAt && item.publishedAt.getTime() < createdAt) seen.push(item);
    else candidates.push(item);
  }
  return { candidates, limit: isInboxMonitor(options) ? INBOX_RUN_LIMIT : options.maxPerRun, seen, lastSeenAt, initializes: false };
}

export interface ContentRequest {
  sourceType: "x" | "url" | "text";
  sourceUrl?: string;
  sourceText?: string;
  sourceKey?: string;
  title?: string;
  context?: string;
}

/** Supported post/video links import like "Dari link"; other feed items become text content. */
export function itemToContentRequest(kind: string, item: FeedItem, options: Record<string, any> | null): ContentRequest {
  const context = normalizeMonitorOptions(options, kind).context;
  const link = item.url ? parseVideoLink(item.url) : null;
  if (link) return { sourceType: link.platform === "x" ? "x" : "url", sourceUrl: link.url, ...(context ? { context } : {}) };
  if (kind !== "rss") throw new Error(`Link item tidak didukung: ${item.url || item.key}`);
  const sourceText = [item.title, item.summary && item.summary !== item.title ? item.summary.slice(0, 4000) : "", item.url ? `Sumber: ${item.url}` : ""]
    .filter(Boolean).join("\n\n");
  const identity = item.url || item.key;
  return {
    sourceType: "text",
    sourceText,
    title: item.title.slice(0, 512),
    sourceKey: `feed:sha256:${createHash("sha256").update(identity).digest("hex")}`,
    ...(context ? { context } : {}),
  };
}
