import { parseLrc, type TimedLine, type TimedWord } from "@mokusocial/shared";
import { estimateSungSeconds, hasCjk, nameSimilarity } from "./text";

/** LRCLIB (https://lrclib.net) public lyrics database. No key; asks for a descriptive User-Agent. */
export const LRCLIB_BASE = "https://lrclib.net";
export const LRCLIB_USER_AGENT = "Mokusocial/1.0 (https://mokusocial.mokultur.com)";

export interface LrclibTrack {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string | null;
  duration?: number | null;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

export interface LrclibQuery {
  title: string;
  artist?: string;
  album?: string;
  /** Song length in seconds; LRCLIB matches within ±2 s. */
  duration?: number;
  /** Other spellings of the title (native script, romanized). */
  altTitles?: string[];
  /** Language hint, e.g. "ja": prefer lyrics in that script. */
  language?: string;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function asTrack(value: any): LrclibTrack | null {
  if (!value || typeof value !== "object" || typeof value.id !== "number" || typeof value.trackName !== "string") return null;
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  return {
    id: value.id,
    trackName: value.trackName,
    artistName: typeof value.artistName === "string" ? value.artistName : "",
    albumName: text(value.albumName),
    duration: typeof value.duration === "number" ? value.duration : null,
    instrumental: value.instrumental === true,
    plainLyrics: text(value.plainLyrics),
    syncedLyrics: text(value.syncedLyrics),
  };
}

async function getJson(fetchImpl: FetchLike, url: string, timeoutMs: number): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { headers: { "User-Agent": LRCLIB_USER_AGENT, Accept: "application/json" }, signal: controller.signal });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`LRCLIB ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Ranks a candidate: title/artist match, synced lyrics, script preference and duration. */
export function scoreLrclibTrack(track: LrclibTrack, query: LrclibQuery): number {
  if (track.instrumental || (!track.syncedLyrics && !track.plainLyrics)) return -1;
  const titles = [query.title, ...(query.altTitles ?? [])].filter(Boolean);
  const title = Math.max(...titles.map(t => nameSimilarity(track.trackName, t)));
  const artist = query.artist ? nameSimilarity(track.artistName, query.artist) : 0.5;
  let score = title * 3 + artist * 2 + (track.syncedLyrics ? 1.5 : 0);
  const lyrics = track.syncedLyrics || track.plainLyrics || "";
  if (query.language === "ja" || query.language === "ko" || query.language === "zh") score += hasCjk(lyrics) ? 1 : -1;
  else if (query.language && query.language !== "ja") score += hasCjk(lyrics) ? -0.5 : 0.25;
  if (query.album && track.albumName) score += nameSimilarity(track.albumName, query.album) * 0.5;
  if (query.duration && track.duration) score += Math.abs(track.duration - query.duration) <= 3 ? 0.75 : 0;
  return score;
}

/**
 * Collects candidates from `/api/get` and `/api/search` and returns them best first.
 * Network failures of single requests are tolerated; an empty list means "not found".
 */
export async function searchLrclib(query: LrclibQuery, options: { fetch?: FetchLike; timeoutMs?: number; base?: string } = {}): Promise<LrclibTrack[]> {
  const fetchImpl = options.fetch ?? (globalThis.fetch as FetchLike);
  const base = (options.base ?? LRCLIB_BASE).replace(/\/+$/, "");
  const timeoutMs = options.timeoutMs ?? 12000;
  const found = new Map<number, LrclibTrack>();
  const add = (value: any) => { const track = asTrack(value); if (track && !found.has(track.id)) found.set(track.id, track); };
  const params = (entries: Record<string, string | number | undefined>) =>
    new URLSearchParams(Object.entries(entries).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString();
  const titles = [...new Set([query.title, ...(query.altTitles ?? [])].map(t => t?.trim()).filter(Boolean) as string[])];
  const requests: string[] = [];
  if (query.artist) {
    requests.push(`${base}/api/get?${params({ track_name: query.title, artist_name: query.artist, album_name: query.album, duration: query.duration ? Math.round(query.duration) : undefined })}`);
    for (const title of titles) requests.push(`${base}/api/search?${params({ track_name: title, artist_name: query.artist })}`);
  }
  requests.push(`${base}/api/search?${params({ q: [query.artist, query.title].filter(Boolean).join(" ") })}`);
  let failures = 0;
  for (const url of requests) {
    try {
      const body = await getJson(fetchImpl, url, timeoutMs);
      if (Array.isArray(body)) body.slice(0, 20).forEach(add);
      else if (body) add(body);
    } catch {
      failures++;
    }
  }
  if (failures === requests.length) throw new Error("LRCLIB tidak dapat dihubungi.");
  return [...found.values()]
    .map(track => ({ track, score: scoreLrclibTrack(track, query) }))
    .filter(item => item.score >= 2.5)
    .sort((a, b) => b.score - a.score)
    .map(item => item.track);
}

/**
 * Parses LRC, including the "enhanced" word tags `<mm:ss.xx>` some LRCLIB entries carry,
 * and caps lines that are followed by long instrumental gaps.
 */
export function parseSyncedLyrics(lrc: string): TimedLine[] {
  const hasWordTags = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/.test(lrc);
  const out: TimedLine[] = [];
  for (const line of parseLrc(lrc, 4)) {
    let next: TimedLine = line;
    if (hasWordTags && /<\d/.test(line.text)) {
      const parts = [...line.text.matchAll(/<(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)>([^<]*)/g)];
      const at = (part: RegExpMatchArray) => Number(part[1]) * 60 + Number(part[2].replace(":", "."));
      const words: TimedWord[] = parts
        .map((part, index) => {
          const start = at(part);
          const end = parts[index + 1] ? at(parts[index + 1]) : line.end;
          return { start, end: Math.max(start + 0.05, end), text: part[3].trim() };
        })
        .filter(word => word.text);
      const text = line.text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
      next = { ...line, text, ...(words.length ? { words } : {}) };
    }
    if (!next.text) continue;
    const cap = next.start + Math.max(6, estimateSungSeconds(next.text) * 1.8);
    const lastWordEnd = next.words?.length ? next.words[next.words.length - 1].end + 0.5 : 0;
    out.push({ ...next, end: Math.max(next.start + 0.3, Math.min(next.end, Math.max(cap, lastWordEnd))) });
  }
  return out;
}

/** Plain lyrics → non-empty lines (no timing). Section markers like "[Chorus]" are dropped. */
export function parsePlainLyrics(text: string): string[] {
  return text.split(/\r?\n/).map(line => line.trim()).filter(line => line && !/^\[[^\]]*\]$/.test(line));
}
