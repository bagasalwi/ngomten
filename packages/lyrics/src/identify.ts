import { chatJson, extractJson, type LyricsAiConfig } from "./ai";
import { aiReady } from "@ngomten/shared/src/ai-chat";

/** What the source says about the clip; any field may be missing. */
export interface SongContext {
  title?: string | null;
  sourceText?: string | null;
  sourceUrl?: string | null;
  context?: string | null;
  caption?: string | null;
  filename?: string | null;
  /** First words heard in the clip (speech transcript), if available. */
  heardLyrics?: string | null;
  /** Title/artist typed by the editor: treated as correct, the model only completes the rest. */
  known?: { title: string; artist?: string } | null;
}

export interface SongIdentification {
  title: string;
  artist: string;
  album?: string;
  /** Native-script title when it differs, e.g. "アイドル" for "Idol". */
  originalTitle?: string;
  /** Record label / rights holder, e.g. "Sony Music Entertainment Japan". */
  label?: string;
  language?: string;
  /** 0–1, as reported by the model (heuristics report ≤ 0.5). */
  confidence: number;
  method: "manual" | "ai" | "heuristic";
}

const clean = (value: unknown, max = 160): string | undefined => {
  if (typeof value !== "string") return undefined;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text || /^(null|unknown|tidak diketahui|n\/a|-)$/i.test(text)) return undefined;
  return text.slice(0, max);
};

/** Reads the model's JSON answer; null when it is unusable or the song is unknown. */
export function parseSongIdentification(raw: string | null | undefined): SongIdentification | null {
  if (!raw) return null;
  const value = extractJson(raw, "object") as Record<string, unknown> | undefined;
  if (!value || typeof value !== "object") return null;
  const title = clean(value.title), artist = clean(value.artist);
  if (!title || !artist) return null;
  const confidence = typeof value.confidence === "number" && Number.isFinite(value.confidence) ? Math.min(1, Math.max(0, value.confidence)) : 0.5;
  const language = clean(value.language, 8)?.toLowerCase();
  return {
    title, artist,
    album: clean(value.album),
    originalTitle: clean(value.originalTitle ?? value.original_title),
    label: clean(value.label ?? value.credit)?.replace(/^©\s*/, ""),
    language: language && /^[a-z]{2}(-[a-z]{2})?$/.test(language) ? language : undefined,
    confidence,
    method: "ai",
  };
}

/** Common upload titles: "Artist - Song (Official Video)", "Artist「Song」", "Song / Artist". */
export function guessSongFromTitle(title: string | null | undefined): SongIdentification | null {
  if (!title) return null;
  const base = title
    .replace(/[([【][^)\]】]*(official|mv|music video|lyric|lirik|audio|live|ver\.|version|4k|hd|full)[^)\]】]*[)\]】]/gi, "")
    .replace(/\b(official (music )?video|music video|official audio|lyrics?|mv)\b/gi, "")
    .replace(/#\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const quoted = /^(.+?)\s*[「『“"](.+?)[」』”"]/.exec(base);
  if (quoted) return { artist: quoted[1].trim(), title: quoted[2].trim(), confidence: 0.4, method: "heuristic" };
  const dash = /^(.+?)\s+[-–—]\s+(.+)$/.exec(base);
  if (dash) return { artist: dash[1].trim(), title: dash[2].trim(), confidence: 0.35, method: "heuristic" };
  return null;
}

/** Words around a song title in headlines and upload titles, never part of the title itself. */
const TITLE_NOISE = /\b(?:opening|ending|insert song|theme song|ost|op|ed|full(?: version| ver\.?)?|tv size|lyrics?|lirik|official|mv|music video|cover)\b/gi;

/**
 * A searchable song title from a headline typed into the title field:
 * "Fatima, Salah Satu Opening Yang Entah Kenapa Feelsnya Ngena banget.." → "Fatima".
 * Cuts at the first `,` `|` ` - ` `–` `—` `(` `[` `【`, drops noise words and trailing dots.
 * Returns null when nothing changes or nothing usable is left.
 */
export function cleanSongTitle(title: string | null | undefined): string | null {
  const original = String(title ?? "").replace(/\s+/g, " ").trim();
  if (!original) return null;
  const cut = original.split(/\s*(?:[,|，｜(\[【（]|\s-\s|[–—])\s*/)[0];
  const cleaned = cut.replace(TITLE_NOISE, " ").replace(/[.…。・\s]+$/u, "").replace(/^[\s"'“”「『]+|[\s"'“”」』]+$/gu, "").replace(/\s+/g, " ").trim();
  if (!cleaned || cleaned === original || !/[\p{L}\p{N}]/u.test(cleaned)) return null;
  return cleaned;
}

export function buildIdentifyMessages(context: SongContext, searchResults?: string) {
  const part = (label: string, value?: string | null, max = 600) => (value?.trim() ? `${label}: ${value.trim().slice(0, max)}` : "");
  const user = [
    part("Judul konten", context.title, 300),
    part("Nama file", context.filename, 200),
    part("URL sumber", context.sourceUrl, 300),
    part("Teks sumber", context.sourceText, 1200),
    part("Konteks editor", context.context, 400),
    part("Caption", context.caption, 400),
    part("Lirik yang terdengar (transkrip otomatis, bisa keliru)", context.heardLyrics, 400),
    context.known ? `Lagu sudah dipastikan editor: "${context.known.title}"${context.known.artist ? ` oleh ${context.known.artist}` : ""}. Lengkapi album, originalTitle, label, dan language untuk lagu ini.` : "",
    searchResults ? `Hasil pencarian web:\n${searchResults.slice(0, 2500)}` : "",
    'Jawab JSON saja: {"title": string|null, "artist": string|null, "album": string|null, "originalTitle": string|null, "label": string|null, "language": "ja"|"ko"|"en"|"id"|"zh"|null, "confidence": 0-1}.',
    "title/artist memakai ejaan resmi yang dipakai platform musik. originalTitle = judul dalam aksara asli bila berbeda. label = label rekaman / pemegang hak. Jika tidak yakin, isi null; jangan menebak.",
  ].filter(Boolean).join("\n\n");
  return [
    { role: "system" as const, content: "Kamu mengidentifikasi lagu dari klip video untuk kredit postingan media pop culture. Balas hanya JSON yang valid." },
    { role: "user" as const, content: user },
  ];
}

export async function identifySong(
  context: SongContext,
  deps: { ai?: LyricsAiConfig | null; fetch?: (input: string, init?: RequestInit) => Promise<Response>; search?: (query: string) => Promise<string | undefined> } = {},
): Promise<SongIdentification | null> {
  const guess = guessSongFromTitle(context.title) ?? guessSongFromTitle(context.filename);
  if (!deps.ai || !aiReady(deps.ai.apiKey, deps.ai.apiBase)) return guess;
  const query = (context.known ? [context.known.title, context.known.artist] : [context.title, context.heardLyrics?.slice(0, 80)]).filter(Boolean).join(" ").trim();
  const searchResults = deps.search && query ? await deps.search(`${query} lagu penyanyi`).catch(() => undefined) : undefined;
  const raw = await chatJson(deps.ai, buildIdentifyMessages(context, searchResults), { fetch: deps.fetch, maxTokens: 1024 });
  return parseSongIdentification(raw) ?? guess;
}
