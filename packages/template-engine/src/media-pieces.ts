import type { TimedLine } from "@ngomten/shared/src/timed-text";
import { VIDEO_TRIM_MIN, videoTrimInputArgs, videoTrimRange, type VideoTrimRange } from "./video-trim";

/**
 * Belah klip: one source video used in several pieces, played one after another in list order
 * (`config.mediaPieces`). Without a list there is one piece, the plain cut of video-trim.ts, whose
 * two keys stay written as the pieces' outer bounds.
 *
 * Every time in a config (lyric lines, cards, inserts, a cover's frame) stays the source video's
 * second: cutting, dropping or moving a piece rewrites nothing. The functions here say where such a
 * second lands in the reel; the renderer and the previews both read them. Pure.
 */
export interface MediaPiece { start: number; end: number }
export interface PiecesConfig { mediaPieces?: unknown; mediaTrimStart?: unknown; mediaTrimEnd?: unknown }
/** What a piece edit writes into the config. */
export interface PiecesPatch { mediaPieces: MediaPiece[] | null; mediaTrimStart: number; mediaTrimEnd: number | null }

export const MEDIA_PIECES_MAX = 20;
/** The longest reel a render makes (seconds). */
export const REEL_MAX_SECONDS = 180;

/** The config keys of a cut, and the values that mean "the whole video". */
export const MEDIA_CUT_KEYS = ["mediaTrimStart", "mediaTrimEnd", "mediaPieces"] as const;
export const NO_MEDIA_CUT: PiecesPatch = { mediaTrimStart: 0, mediaTrimEnd: null, mediaPieces: null };
/** The cut saved in a config (only the keys it has, only usable values): what a reload or a template switch keeps. */
export function pickMediaCut(config: Record<string, unknown> | null | undefined): Partial<PiecesPatch> {
  const usable = (key: string, value: unknown) => (key === "mediaPieces" ? Array.isArray(value) && value.length > 0 : finite(value) || (key === "mediaTrimEnd" && value === null));
  return Object.fromEntries(MEDIA_CUT_KEYS.filter((key) => usable(key, config?.[key])).map((key) => [key, config![key]]));
}
/** Two seconds this close are the same cut. */
const SAME = 0.0005;

const round = (value: number) => Math.round(value * 1000) / 1000;
const round1 = (value: number) => Math.round(value * 10) / 10;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** Whether the plain keys are still the list's outer bounds: an editor that only knows those (the Android app, the API) may have set a new cut, which then counts. */
function agrees(list: MediaPiece[], config: PiecesConfig | null | undefined): boolean {
  if (!list.length) return false;
  const near = (value: unknown, bound: number) => !finite(value) || Math.abs(value - bound) <= 0.15;
  return near(config?.mediaTrimStart, Math.min(...list.map((p) => p.start))) && near(config?.mediaTrimEnd, Math.max(...list.map((p) => p.end)));
}

/** The pieces as they play, inside the video and never over each other. A split without a drop is two pieces that touch. */
export function mediaPieces(config: PiecesConfig | null | undefined, sourceDuration: number): MediaPiece[] {
  const plain = videoTrimRange(config, sourceDuration);
  if (!plain.duration) return [];
  const pieces: MediaPiece[] = [];
  const list = (Array.isArray(config?.mediaPieces) ? config.mediaPieces.slice(0, MEDIA_PIECES_MAX) : []).filter((item): item is MediaPiece => Boolean(item) && finite(item.start) && finite(item.end));
  for (const item of agrees(list, config) ? list : []) {
    let start = Math.max(0, item.start), end = Math.min(sourceDuration, item.end);
    // A second already used by an earlier piece belongs to that one.
    for (const used of pieces) {
      if (start < used.end && end > used.start) { if (start >= used.start) start = used.end; else end = used.start; }
    }
    if (end - start >= 0.1) pieces.push({ start: round(start), end: round(end) });
  }
  return pieces.length ? pieces : [{ start: plain.start, end: plain.end }];
}

/** Pieces that continue each other are one: what the renderer has to cut. */
function joined(pieces: MediaPiece[]): MediaPiece[] {
  const out: MediaPiece[] = [];
  for (const piece of pieces) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.end - piece.start) <= SAME) last.end = piece.end;
    else out.push({ ...piece });
  }
  return out;
}

/** The part of the video a reel of at most `max` seconds uses; `pieces` only when there is more than one. */
export function keptRange(config: PiecesConfig | null | undefined, sourceDuration: number, max = Infinity): VideoTrimRange {
  const pieces: MediaPiece[] = [];
  let room = max;
  for (const piece of joined(mediaPieces(config, sourceDuration))) {
    if (room < 0.1) break;
    const end = Math.min(piece.end, round(piece.start + room));
    pieces.push({ start: piece.start, end });
    room -= end - piece.start;
  }
  if (!pieces.length) return { start: 0, end: 0, duration: 0, trimmed: false };
  const start = Math.min(...pieces.map((p) => p.start)), end = Math.max(...pieces.map((p) => p.end));
  const duration = round(pieces.reduce((sum, p) => sum + p.end - p.start, 0));
  if (pieces.length > 1) return { start, end, duration, trimmed: true, pieces };
  // One piece: the plain cut, judged as videoTrimRange does. A video only shortened by `max` is not a cut.
  const listed = Array.isArray(config?.mediaPieces) && config.mediaPieces.length > 0;
  const trimmed = listed ? start > 0 || (end < sourceDuration - SAME && duration < max - SAME) || duration < joined(mediaPieces(config, sourceDuration)).reduce((sum, p) => sum + p.end - p.start, 0) - SAME
    : start > 0 || (videoTrimRange(config, sourceDuration).trimmed && duration < max - SAME);
  return { start, end, duration, trimmed };
}

/** What a reel (REEL_MAX_SECONDS at most) uses of its video: a long video may be cut anywhere in it. */
export const reelKeptRange = (config: PiecesConfig | null | undefined, sourceDuration: number) => keptRange(config, sourceDuration, REEL_MAX_SECONDS);

type Range = Pick<VideoTrimRange, "start" | "end" | "duration" | "pieces">;
/** The pieces of a range in play order, each with its second in the reel. */
export function reelPieces(range: Range): Array<MediaPiece & { at: number }> {
  let at = 0;
  return (range.pieces ?? [{ start: range.start, end: range.end }]).map((piece) => {
    const placed = { ...piece, at: round(at) };
    at += piece.end - piece.start;
    return placed;
  });
}

/** The reel's second at the video's second `time`; a moment in a dropped part is the next picture's. */
export function reelSecond(time: number, range: Range): number {
  const pieces = reelPieces(range);
  const inside = pieces.find((p) => time >= p.start && time < p.end);
  if (inside) return round(inside.at + time - inside.start);
  const next = pieces.filter((p) => p.start > time).sort((a, b) => a.start - b.start)[0];
  return next ? next.at : range.duration;
}

/** The video's second at the reel's second `time`. */
export function sourceSecond(time: number, range: Range): number {
  const pieces = reelPieces(range);
  const at = Math.max(0, time);
  const piece = [...pieces].reverse().find((p) => at >= p.at) ?? pieces[0];
  return round(Math.min(piece.end, piece.start + at - piece.at));
}

/** Every part of a window of the video (`end` null: to the end) as the reel shows it, in its order: a move can tear one apart. */
export function windowsInReel(start: number, end: number | null, range: Range): Array<{ start: number; end: number }> {
  const runs: Array<{ start: number; end: number }> = [];
  for (const piece of reelPieces(range)) {
    const from = Math.max(start, piece.start), to = Math.min(end ?? Infinity, piece.end);
    if (to <= from) continue;
    const run = { start: round(piece.at + from - piece.start), end: round(piece.at + to - piece.start) };
    const last = runs[runs.length - 1];
    if (last && Math.abs(last.end - run.start) <= SAME) last.end = run.end;
    else runs.push(run);
  }
  return runs;
}
/** The longest part of a window in the reel; null when none of it is left. */
export function windowInReel(start: number, end: number | null, range: Range): { start: number; end: number } | null {
  return windowsInReel(start, end, range).sort((a, b) => b.end - b.start - (a.end - a.start))[0] ?? null;
}

/** Timed lines (subtitles, lyrics; shown at line time + `offset`) in the reel's seconds, in its order. */
export function linesInReel(lines: TimedLine[], offset: number, range: Range): TimedLine[] {
  const out: Array<TimedLine & { from: number }> = [];
  for (const piece of reelPieces(range)) {
    const into = (value: number) => round(piece.at + Math.max(piece.start, Math.min(piece.end, value + offset)) - piece.start);
    lines.forEach((line, from) => {
      if (line.end + offset <= piece.start || line.start + offset >= piece.end) return;
      const words = line.words?.filter((w) => w.end + offset > piece.start && w.start + offset < piece.end).map((w) => ({ ...w, start: into(w.start), end: into(w.end) }));
      const part = { ...line, start: into(line.start), end: into(line.end), ...(line.words ? { words } : {}), from };
      // The same line on both sides of a dropped part is one line on screen.
      const before = out.find((l) => l.from === from && Math.abs(l.end - part.start) <= SAME);
      if (before) { before.end = part.end; if (before.words) before.words = [...before.words, ...(part.words ?? [])]; }
      else out.push(part);
    });
  }
  return out.filter((line) => line.end > line.start).sort((a, b) => a.start - b.start).map(({ from: _from, ...line }) => line);
}

// ------------------------------------------------------------------------------------------------
// The render

/**
 * ffmpeg options before the video's `-i` that read only the kept part (seek and length), or its first
 * piece (the renderer adds the others, video-renderer/pieces.ts). The length sits on the input, not
 * only on the output, so whatever follows the clip (Compare's Bergantian holds its last frame, then
 * plays B) starts at the cut. Empty for an untrimmed video.
 */
export function videoCutInputArgs(range: VideoTrimRange | null | undefined): string[] {
  if (!range?.trimmed) return [];
  const first = range.pieces?.[0] ?? range;
  return [...videoTrimInputArgs({ ...range, start: first.start }), "-t", String(round(first.end - first.start))];
}

/**
 * The config with its times in the reel's own seconds, for a video whose kept part starts later or
 * comes in pieces: lyric lines with their offset, a floating card's window (layerCardStart /
 * layerCardDuration), the voice a quote follows, and in pieces a Reels Card's card, logo and inserts
 * (for a plain cut its own filter does that). The config itself when nothing moves.
 */
export function cutConfig<T extends Record<string, any>>(config: T, range: VideoTrimRange | null | undefined): T {
  if (!range?.trimmed || (!range.start && !range.pieces)) return config;
  const out: Record<string, any> = { ...config };
  /** A window as [start, length] (null length: to the reel's end), and all its parts when a move tore it apart. */
  const place = (start: number, length: number | null) => {
    const parts = windowsInReel(start, length === null ? null : start + length, range);
    const timed = (window: { start: number; end: number }) => ({ start: window.start, length: length === null && window.end >= range.duration - SAME ? null : round(window.end - window.start) });
    const longest = [...parts].sort((a, b) => b.end - b.start - (a.end - a.start))[0];
    return longest ? { ...timed(longest), parts: parts.map(timed), windows: parts.length > 1 ? parts : undefined } : null;
  };
  // The offset goes into the lines, so the cut applies to where a line shows.
  if (Array.isArray(config.lyrics?.lines)) {
    out.lyrics = { ...config.lyrics, lines: linesInReel(config.lyrics.lines as TimedLine[], Number(config.lyricsOffsetSeconds) || 0, range) };
    out.lyricsOffsetSeconds = 0;
  }
  const from = Math.max(0, Number(config.layerCardStart) || 0), length = config.layerCardDuration != null && Number(config.layerCardDuration) > 0 ? Number(config.layerCardDuration) : null;
  if (from > 0 || length !== null) {
    const card = place(from, length);
    // None of it left: a start at the reel's end, which never shows.
    out.layerCardStart = card ? card.start : range.duration;
    out.layerCardDuration = card ? card.length : null;
    if (card?.windows) out.layerCardWindows = card.windows;
  }
  if (Array.isArray(config.quoteTiming?.words)) {
    const at = (value: number) => reelSecond(value + (Number(config.quoteOffset) || 0), range);
    const first = at(config.quoteTiming.start);
    out.quoteTiming = {
      ...config.quoteTiming, start: first, end: Math.max(first + 0.01, at(config.quoteTiming.end)),
      words: config.quoteTiming.words.map((word: { start: number; end: number }) => ({ ...word, start: at(word.start), end: Math.max(at(word.start), at(word.end)) })),
    };
    out.quoteOffset = 0;
  }
  if (range.pieces && config.cardStartSeconds !== undefined) {
    const card = place(Number(config.cardStartSeconds) || 0, config.cardDurationSeconds ?? null);
    if (card) { out.cardStartSeconds = card.start; out.cardDurationSeconds = card.length; if (card.windows) out.cardWindows = card.windows; } else { out.cardVisible = false; out.cardStartSeconds = 0; out.cardDurationSeconds = null; }
    const logo = place(Number(config.logoStartSeconds) || 0, config.logoDurationSeconds ?? null);
    if (logo) { out.logoStartSeconds = logo.start; out.logoDurationSeconds = logo.length; if (logo.windows) out.logoWindows = logo.windows; } else { out.logoType = "none"; out.logoStartSeconds = 0; out.logoDurationSeconds = null; }
    // An insert in several parts becomes one insert per part (at most the ten a card may have).
    if (Array.isArray(config.inserts)) out.inserts = config.inserts.flatMap((insert: { id: string; start: number; duration: number | null }) =>
      (place(insert.start, insert.duration)?.parts ?? []).map((part, index) => ({ ...insert, id: index ? `${insert.id}-${index + 1}` : insert.id, start: part.start, duration: part.length }))).slice(0, 10);
    Object.assign(out, NO_MEDIA_CUT);
  }
  return out as T;
}

// ------------------------------------------------------------------------------------------------
// Editing: each returns what to write into the config, or null when it cannot be done.

/** The config keys for a list of pieces; one piece is the plain cut. */
export function piecesPatch(pieces: MediaPiece[], sourceDuration: number): PiecesPatch {
  const tenths = pieces.map((p) => ({ start: round1(p.start), end: p.end >= sourceDuration - 0.05 ? round(sourceDuration) : round1(p.end) }));
  const start = Math.min(...tenths.map((p) => p.start)), end = Math.max(...tenths.map((p) => p.end));
  return { mediaPieces: tenths.length > 1 ? tenths : null, mediaTrimStart: start, mediaTrimEnd: end >= sourceDuration - 0.05 ? null : end };
}

/** Belah: the piece under the video's second `at` becomes two. */
export function splitPiece(config: PiecesConfig, at: number, sourceDuration: number): PiecesPatch | null {
  const pieces = mediaPieces(config, sourceDuration), cut = round1(at);
  const index = pieces.findIndex((p) => cut - p.start >= VIDEO_TRIM_MIN - SAME && p.end - cut >= VIDEO_TRIM_MIN - SAME);
  if (index < 0 || pieces.length >= MEDIA_PIECES_MAX) return null;
  return piecesPatch(pieces.flatMap((p, i) => (i === index ? [{ start: p.start, end: cut }, { start: cut, end: p.end }] : [p])), sourceDuration);
}

/** Buang: the reel without one piece; its last piece stays. */
export function dropPiece(config: PiecesConfig, index: number, sourceDuration: number): PiecesPatch | null {
  const pieces = mediaPieces(config, sourceDuration);
  return pieces.length > 1 && pieces[index] ? piecesPatch(pieces.filter((_, i) => i !== index), sourceDuration) : null;
}

/** One place earlier (−1) or later (1) in the play order. */
export function movePiece(config: PiecesConfig, index: number, direction: 1 | -1, sourceDuration: number): PiecesPatch | null {
  const pieces = mediaPieces(config, sourceDuration), to = index + direction;
  if (!pieces[index] || !pieces[to]) return null;
  [pieces[index], pieces[to]] = [pieces[to], pieces[index]];
  return piecesPatch(pieces, sourceDuration);
}

/** One edge of a piece at the video's second `to`, short of its neighbours in the video. */
export function trimPieceEdge(config: PiecesConfig, index: number, edge: "start" | "end", to: number, sourceDuration: number): PiecesPatch | null {
  const pieces = mediaPieces(config, sourceDuration), piece = pieces[index];
  if (!piece) return null;
  const others = pieces.filter((_, i) => i !== index);
  if (edge === "start") {
    const floor = Math.max(0, ...others.filter((p) => p.end <= piece.start + SAME).map((p) => p.end));
    piece.start = Math.max(floor, Math.min(to, piece.end - VIDEO_TRIM_MIN));
  } else {
    const ceiling = Math.min(sourceDuration, ...others.filter((p) => p.start >= piece.end - SAME).map((p) => p.start));
    piece.end = Math.min(ceiling, Math.max(to, piece.start + VIDEO_TRIM_MIN));
  }
  return piecesPatch(pieces, sourceDuration);
}

/** An ffmpeg `enable` expression for the seconds a layer shows ("0": never). */
export const shownBetween = (windows: Array<{ start: number; end: number }>) =>
  windows.filter((w) => w.end > w.start).map((w) => `gte(t,${round(w.start)})*lt(t,${round(w.end)})`).join("+") || "0";
