import { sliceTimedLines, type SongInfo, type TimedLine } from "@mokusocial/shared";
import type { LyricsAiConfig } from "./ai";
import { alignClipToSong, timePlainLyrics, LOW_CONFIDENCE } from "./align";
import { cleanSongTitle, guessSongFromTitle, identifySong, type SongContext, type SongIdentification } from "./identify";
import { parsePlainLyrics, parseSyncedLyrics, searchLrclib, type LrclibTrack } from "./lrclib";
import { nameSimilarity } from "./text";
import { timeTranscriptLyrics } from "./transcript-timing";
import { addRomanizationAndTranslation } from "./translate";

export type LyricsAlignment = "aligned" | "low_confidence" | "pending_transcript" | "manual" | "transcript_only" | "unsynced" | "none";

/** Everything worth caching between runs (stored in the `transcripts` row, kind "lyrics"). */
export interface LyricsCache {
  song: SongInfo;
  language?: string;
  originalTitle?: string;
  /** Song-timeline lines (synced lyrics), with cached romanized/translation. */
  fullLines: TimedLine[];
  /** Untimed official lines when LRCLIB only had plain lyrics. */
  plainLines?: string[];
  synced: boolean;
  lrclibId?: number;
}

export interface ResolveLyricsInput {
  context: SongContext;
  /** Length of the clip being rendered, seconds. */
  clipDuration: number;
  /** Speech transcript of the clip (clip timeline), if ready. */
  speech?: TimedLine[] | null;
  /** Manual song override from the editor. */
  override?: { title?: string; artist?: string } | null;
  /** Manual "song time at clip start"; skips automatic alignment. */
  clipOffsetSeconds?: number | null;
  /** Previous result for this output. */
  cache?: LyricsCache | null;
  /** Re-align/re-slice only: keep the cached song and lyrics. */
  reuseCache?: boolean;
  translate?: boolean;
}

/**
 * The typed title found nothing on LRCLIB, but a cleaned title ("Fatima" from a headline) or the
 * automatic identification did. `typed` is what the editor sent, `used` the title that worked.
 */
export interface TitleFallback { typed: string; used: string; via: "cleaned" | "identified" }

export interface ResolveLyricsResult extends LyricsCache {
  identifyConfidence: number;
  identifyMethod: SongIdentification["method"] | "cache" | "none";
  found: boolean;
  clipOffsetSeconds: number;
  /** Alignment confidence 0–1 (1 for manual offsets). */
  confidence: number;
  alignment: LyricsAlignment;
  ambiguous: boolean;
  /** Clip-timeline lines for the template (only the clip window). */
  lines: TimedLine[];
  /** Indonesian status message for the editor, if something needs attention. */
  notice?: string;
  titleFallback?: TitleFallback;
}

export interface ResolveLyricsDeps {
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  ai?: LyricsAiConfig | null;
  /** Web search returning a formatted result block (e.g. searchWebForCaption). */
  search?: (query: string) => Promise<string | undefined>;
}

const round = (value: number) => Math.round(value * 100) / 100;
/** A title with headline noise removed, or as it is when there is nothing to remove. */
const cleanTitle = (title: string) => cleanSongTitle(title) ?? (title.trim() || null);

/** Script-based guess from heard text: kana → ja, hangul → ko, han only → zh. */
export function detectLanguage(text: string): string | undefined {
  if (/[\u3040-\u30ff]/.test(text)) return "ja";
  if (/[\uac00-\ud7af]/.test(text)) return "ko";
  if (/[\u4e00-\u9fff]/.test(text)) return "zh";
  return undefined;
}

export function composeSongCredit(label?: string, artist?: string): string | undefined {
  if (label) return /^©/.test(label) ? label : `© ${label}`;
  return artist ? `© ${artist}` : undefined;
}

/** Copies cached romanized/translation from song-timeline lines onto matching clip lines and back. */
function mergeExtras(target: TimedLine[], source: TimedLine[], shift: number): TimedLine[] {
  return target.map(line => {
    const match = source.find(other => other.text === line.text && Math.abs(other.start - (line.start + shift)) < 0.75);
    if (!match) return line;
    const romanized = line.romanized ?? match.romanized;
    const parts = line.romanizedParts ?? (romanized === match.romanized ? match.romanizedParts : undefined);
    return { ...line, romanized, translation: line.translation ?? match.translation, ...(parts?.length ? { romanizedParts: parts } : {}) };
  });
}

function pickByAlignment(tracks: LrclibTrack[], speech: TimedLine[] | null | undefined, clipDuration: number): LrclibTrack | undefined {
  if (!tracks.length) return undefined;
  if (!speech?.length) return tracks[0];
  const seen = new Set<string>();
  let best: { track: LrclibTrack; score: number } | undefined;
  for (const [rank, track] of tracks.slice(0, 8).entries()) {
    const key = (track.syncedLyrics || track.plainLyrics || "").slice(0, 400);
    if (seen.has(key)) continue;
    seen.add(key);
    const score = track.syncedLyrics
      ? alignClipToSong(parseSyncedLyrics(track.syncedLyrics), speech, { clipDuration }).confidence
      : timePlainLyrics(parsePlainLyrics(track.plainLyrics || ""), speech).confidence * 0.9;
    // Earlier (better metadata) candidates win ties.
    const adjusted = score - rank * 0.01;
    if (!best || adjusted > best.score) best = { track, score: adjusted };
  }
  return best?.track ?? tracks[0];
}

export async function resolveLyrics(input: ResolveLyricsInput, deps: ResolveLyricsDeps = {}): Promise<ResolveLyricsResult> {
  const clipDuration = Math.max(1, input.clipDuration || 60);
  const speech = input.speech?.filter(line => line.text?.trim()) ?? null;
  const heard = speech?.map(line => line.text).join(" ").slice(0, 400) || undefined;
  const notices: string[] = [];

  // 1. Which song?
  let identification: SongIdentification | null = null;
  let identifyMethod: ResolveLyricsResult["identifyMethod"] = "none";
  const cache = input.cache ?? null;
  const override = input.override?.title?.trim() ? { title: input.override.title.trim(), artist: input.override.artist?.trim() || "" } : null;
  if (override) {
    const sameAsCache = cache && nameSimilarity(cache.song.title, override.title) === 1 && (!override.artist || nameSimilarity(cache.song.artist, override.artist) === 1);
    if (sameAsCache) {
      identification = { ...override, album: cache!.song.album, label: cache!.song.credit, language: cache!.language, originalTitle: cache!.originalTitle, confidence: 1, method: "manual" };
    } else {
      // The model only completes album, label, native title and language for the given song.
      const details = deps.ai?.apiKey ? await identifySong({ ...input.context, heardLyrics: heard, known: override }, deps) : null;
      identification = { ...override, album: details?.album, label: details?.label, language: details?.language, originalTitle: details?.originalTitle, confidence: 1, method: "manual" };
    }
    identifyMethod = "manual";
  } else if (cache && input.reuseCache) {
    identification = { title: cache.song.title, artist: cache.song.artist, album: cache.song.album, label: cache.song.credit, language: cache.language, originalTitle: cache.originalTitle, confidence: 1, method: "manual" };
    identifyMethod = "cache";
  } else {
    identification = await identifySong({ ...input.context, heardLyrics: heard }, deps);
    identifyMethod = identification?.method ?? "none";
  }

  if (identification && !identification.language && heard) identification.language = detectLanguage(heard);

  // 2. Lyrics: cached when the song is unchanged, otherwise LRCLIB. A typed title that finds
  // nothing is retried cleaned (headline → title), then with the automatic identification; the
  // transcript is used only when all of them fail.
  let fullLines: TimedLine[] = [];
  let plainLines: string[] | undefined;
  let synced = false;
  let lrclibId: number | undefined;
  let found = false;
  let titleFallback: TitleFallback | undefined;
  const sameSong = (song: SongInfo, id: SongIdentification) => nameSimilarity(song.title, id.title) === 1 && (!id.artist || nameSimilarity(song.artist, id.artist) === 1);
  const cacheHasLyrics = !!cache && (cache.fullLines.length > 0 || !!cache.plainLines?.length);
  const useCache = () => { fullLines = cache!.fullLines; plainLines = cache!.plainLines; synced = cache!.synced; lrclibId = cache!.lrclibId; found = cache!.song.lyricsSource === "LRCLIB"; };
  const cacheMatches = cacheHasLyrics && !!identification && sameSong(cache!.song, identification);
  let unreachable = false;
  const search = async (id: SongIdentification): Promise<LrclibTrack | undefined> => {
    try {
      const tracks = await searchLrclib({
        title: id.title, artist: id.artist || undefined, album: id.album,
        altTitles: id.originalTitle ? [id.originalTitle] : [], language: id.language,
      }, { fetch: deps.fetch });
      return pickByAlignment(tracks, speech, clipDuration);
    } catch {
      unreachable = true;
      return undefined;
    }
  };
  const useTrack = (track: LrclibTrack, id: SongIdentification) => {
    found = true;
    lrclibId = track.id;
    if (!id.album && track.albumName) id.album = track.albumName;
    if (track.syncedLyrics) { fullLines = parseSyncedLyrics(track.syncedLyrics); synced = true; }
    else plainLines = parsePlainLyrics(track.plainLyrics || "");
  };
  if (cacheMatches && cache && (input.reuseCache || identifyMethod === "manual")) {
    useCache();
  } else if (identification) {
    let track = await search(identification);
    const typed = identification.title;
    // "Artist - Title" typed as the title, then the title cut out of a headline.
    const split = track ? null : guessSongFromTitle(typed);
    const retries: SongIdentification[] = [];
    if (split && cleanTitle(split.title)) retries.push({ ...identification, title: cleanTitle(split.title)!, artist: identification.artist || split.artist });
    const cleaned = track ? null : cleanSongTitle(typed);
    // A cleaned title without an artist ("Fatima") matches many songs: it is tried after the
    // automatic identification, and only kept when the clip's transcript backs it up.
    let artistless: SongIdentification | null = null;
    if (cleaned) {
      if (identification.artist) retries.push({ ...identification, title: cleaned });
      else artistless = { ...identification, title: cleaned };
    }
    for (const retry of retries) {
      if (track || (retry.title === typed && retry.artist === identification.artist)) continue;
      track = await search(retry);
      if (track) {
        identification = retry;
        if (override) titleFallback = { typed, used: retry.title, via: "cleaned" };
      }
    }
    if (!track && override) {
      // The editor's title found nothing: what would automatic identification say? A previous run
      // that found this output's song on LRCLIB counts, otherwise identify from the source.
      if (cacheHasLyrics && cache!.song.lyricsSource === "LRCLIB" && cache!.song.title && !sameSong(cache!.song, identification)) {
        identification = { title: cache!.song.title, artist: cache!.song.artist, album: cache!.song.album, label: cache!.song.credit?.replace(/^©\s*/, ""), language: cache!.language, originalTitle: cache!.originalTitle, confidence: 1, method: "manual" };
        identifyMethod = "cache";
        titleFallback = { typed: override.title, used: identification.title, via: "identified" };
        useCache();
      } else {
        const auto = await identifySong({ ...input.context, heardLyrics: heard }, deps).catch(() => null);
        if (auto && !(nameSimilarity(auto.title, identification.title) === 1 && nameSimilarity(auto.artist, identification.artist) === 1)) {
          if (!auto.language && heard) auto.language = detectLanguage(heard);
          track = await search(auto);
          if (track) {
            identification = auto;
            identifyMethod = auto.method;
            titleFallback = { typed: override.title, used: auto.title, via: "identified" };
          }
        }
      }
    }
    if (!track && !found && artistless) {
      const candidate = await search(artistless);
      const backed = !candidate || !speech?.length ? !speech?.length : (candidate.syncedLyrics
        ? alignClipToSong(parseSyncedLyrics(candidate.syncedLyrics), speech, { clipDuration }).confidence
        : timePlainLyrics(parsePlainLyrics(candidate.plainLyrics || ""), speech).confidence) >= LOW_CONFIDENCE;
      if (candidate && backed) {
        track = candidate;
        identification = artistless;
        if (override) titleFallback = { typed, used: artistless.title, via: "cleaned" };
        if (!speech?.length) notices.push(`Artis belum diisi: pastikan lirik ini dari lagu "${artistless.title}" yang benar, atau isi artis lalu Generate lirik lagi.`);
      }
    }
    if (track) useTrack(track, identification);
    else if (!found) notices.push(unreachable ? "LRCLIB tidak dapat dihubungi. Coba lagi nanti." : "Lirik lagu ini belum ada di LRCLIB.");
  } else {
    notices.push("Lagu belum dikenali. Isi judul dan artis, lalu tekan Generate lirik.");
  }
  if (titleFallback) notices.push(`Judul "${titleFallback.typed}" tidak ditemukan; lirik diambil untuk "${titleFallback.used}".`);

  // 3. Place the clip inside the song.
  let lines: TimedLine[] = [];
  let offset = input.clipOffsetSeconds ?? 0;
  let confidence = 0;
  let alignment: LyricsAlignment = "none";
  let ambiguous = false;
  if (synced && fullLines.length) {
    if (input.clipOffsetSeconds !== undefined && input.clipOffsetSeconds !== null) {
      alignment = "manual"; confidence = 1;
    } else if (speech?.length) {
      const result = alignClipToSong(fullLines, speech, { clipDuration });
      offset = result.offset; confidence = result.confidence; ambiguous = result.ambiguous;
      alignment = result.lowConfidence ? "low_confidence" : "aligned";
      if (result.lowConfidence) notices.push("Posisi lirik belum pasti. Putar preview dan geser offset bila perlu.");
      else if (ambiguous) notices.push("Bagian lagu ini mirip bagian lain (reff berulang). Periksa offset lirik.");
    } else {
      alignment = "pending_transcript";
      notices.push("Menunggu transkrip klip untuk menyelaraskan lirik. Sementara lirik dimulai dari awal lagu.");
    }
    lines = sliceTimedLines(fullLines, offset, offset + clipDuration);
  } else if (plainLines?.length) {
    if (speech?.length) {
      const timed = timePlainLyrics(plainLines, speech);
      lines = timed.lines; confidence = timed.confidence; offset = 0;
      alignment = timed.confidence < LOW_CONFIDENCE ? "low_confidence" : "aligned";
      if (alignment === "low_confidence") notices.push("Lirik tanpa timing resmi; timing diambil dari transkrip dan mungkin kurang tepat.");
    } else {
      alignment = "unsynced";
      notices.push("Lirik ditemukan tanpa timing. Menunggu transkrip klip untuk menyinkronkan.");
    }
  } else if (speech?.length) {
    // Whisper's timing on singing is coarse: start lines at their first sung word, split merged lines.
    lines = timeTranscriptLyrics(speech);
    alignment = "transcript_only";
    notices.push("Lirik resmi tidak ditemukan; memakai transkripsi otomatis. Teks dan waktunya bisa meleset: periksa tiap baris.");
  } else {
    alignment = "pending_transcript";
  }

  // 4. Romaji + Indonesian translation for the clip window only, cached back into the song lines.
  if (lines.length && input.translate !== false) {
    lines = mergeExtras(lines, fullLines, synced ? offset : 0);
    lines = await addRomanizationAndTranslation(lines, { title: identification?.title, artist: identification?.artist, language: identification?.language }, deps);
    if (synced) {
      fullLines = fullLines.map(line => {
        const match = lines.find(other => other.text === line.text && Math.abs(other.start + offset - line.start) < 0.75);
        if (!match) return line;
        const parts = match.romanizedParts ?? (match.romanized === line.romanized ? line.romanizedParts : undefined);
        return { ...line, romanized: match.romanized ?? line.romanized, translation: match.translation ?? line.translation, ...(parts?.length ? { romanizedParts: parts } : {}) };
      });
    }
  }

  const song: SongInfo = {
    title: identification?.title ?? "",
    artist: identification?.artist ?? "",
    ...(identification?.album ? { album: identification.album } : {}),
    ...(composeSongCredit(identification?.label, identification?.artist) ? { credit: composeSongCredit(identification?.label, identification?.artist) } : {}),
    lyricsSource: found ? "LRCLIB" : alignment === "transcript_only" ? "Transkripsi otomatis" : undefined,
    clipOffsetSeconds: round(offset),
  };
  return {
    song, language: identification?.language, originalTitle: identification?.originalTitle,
    fullLines, plainLines, synced, lrclibId, found,
    identifyConfidence: identification?.confidence ?? 0, identifyMethod,
    clipOffsetSeconds: round(offset), confidence: round(confidence), alignment, ambiguous,
    lines: lines.map(line => ({ ...line, start: round(line.start), end: round(line.end), ...(line.words ? { words: line.words.map(w => ({ ...w, start: round(w.start), end: round(w.end) })) } : {}) })),
    notice: notices.join(" ") || undefined,
    ...(titleFallback ? { titleFallback } : {}),
  };
}
