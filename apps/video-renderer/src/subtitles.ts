import fs from "node:fs/promises";
import path from "node:path";
import { shiftTimedLines, type TimedLine } from "@ngomten/shared";
import { assFilter, buildAssDocument, linesInReel, SUBTITLE_STYLE_DEFAULTS, type TimedTextStyle, type VideoTrimRange } from "@ngomten/template-engine";
import { getLibassFontsDir } from "./libass-fonts";

/**
 * Output config block `subtitles` (content_outputs.config.subtitles).
 * Line times are on the source video timeline; `offsetSeconds` nudges them all.
 */
export interface SubtitleOutputConfig {
  enabled?: boolean;
  style?: Partial<TimedTextStyle>;
  /** Edited copy of the transcript; when absent the ready speech transcript of the source asset is used. */
  lines?: TimedLine[];
  offsetSeconds?: number;
  /** Fill words with the highlight colour as they are spoken (needs word timings). */
  karaoke?: boolean;
}

const MAX_LINES = 1000;
const MAX_TEXT = 400;
const STYLE_KEYS = Object.keys(SUBTITLE_STYLE_DEFAULTS) as (keyof TimedTextStyle)[];

const finite = (value: unknown, fallback = 0) => (typeof value === "number" && Number.isFinite(value) ? value : fallback);

/** Keep only well-formed lines (finite times, non-empty text), sorted by start. */
export function sanitizeSubtitleLines(input: unknown): TimedLine[] {
  if (!Array.isArray(input)) return [];
  return input
    .slice(0, MAX_LINES)
    .filter(line => line && typeof line.text === "string" && line.text.trim())
    .map((line: any) => {
      const start = Math.max(0, finite(line.start));
      const end = Math.max(start, finite(line.end, start));
      const words = Array.isArray(line.words)
        ? line.words
            .filter((word: any) => word && typeof word.text === "string" && word.text.trim())
            .map((word: any) => ({ text: String(word.text).slice(0, MAX_TEXT), start: Math.max(0, finite(word.start)), end: Math.max(0, finite(word.end)) }))
        : undefined;
      return { start, end, text: String(line.text).slice(0, MAX_TEXT), ...(words?.length ? { words } : {}) };
    })
    .filter(line => line.end > line.start)
    .sort((a, b) => a.start - b.start);
}

/** Only known style keys with the right primitive type reach the ASS writer. */
export function sanitizeSubtitleStyle(input: unknown): Partial<TimedTextStyle> {
  const style: Partial<TimedTextStyle> = {};
  if (!input || typeof input !== "object") return style;
  for (const key of STYLE_KEYS) {
    const value = (input as any)[key];
    const expected = typeof SUBTITLE_STYLE_DEFAULTS[key];
    if (typeof value !== expected) continue;
    if (expected === "number" && !Number.isFinite(value)) continue;
    if (key === "position" && !["top", "middle", "bottom"].includes(value)) continue;
    if (/Color$/.test(key) && !/^#[0-9a-f]{6}$/i.test(value)) continue;
    if (key === "fontFamily" && !/^[\w .-]{1,64}$/.test(value)) continue;
    (style as any)[key] = value;
  }
  if (style.fontSize !== undefined) style.fontSize = Math.min(160, Math.max(16, style.fontSize));
  if (style.outlineWidth !== undefined) style.outlineWidth = Math.min(20, Math.max(0, style.outlineWidth));
  if (style.boxOpacity !== undefined) style.boxOpacity = Math.min(1, Math.max(0, style.boxOpacity));
  return style;
}

/**
 * Map source-timeline lines onto the rendered output: shifted by the global offset and by where the
 * kept part starts, or laid over the pieces it plays in (`pieces`: Belah klip).
 */
export function subtitleLinesForOutput(lines: TimedLine[], offsetSeconds = 0, sourceStartSeconds = 0, pieces?: VideoTrimRange | null): TimedLine[] {
  if (pieces?.pieces) return linesInReel(lines, finite(offsetSeconds), pieces);
  const shift = finite(offsetSeconds) - finite(sourceStartSeconds);
  return shift ? shiftTimedLines(lines, shift).filter(line => line.end > line.start) : lines;
}

/** Route the final `[out]` video label of a filtergraph through an extra filter. */
export function appendFinalVideoFilter(filterComplex: string, filter: string): string {
  if (!/\[out\]\s*$/.test(filterComplex)) throw new Error("Filtergraph tidak berakhir dengan label [out].");
  return `${filterComplex.replace(/\[out\]\s*$/, "[presub]")};[presub]${filter}[out]`;
}

/** Return ffmpeg args with the subtitle filter appended to the `-filter_complex` graph. */
export function withSubtitleFilter(args: string[], filter: string): string[] {
  const index = args.indexOf("-filter_complex");
  if (index < 0 || index + 1 >= args.length) throw new Error("Perintah ffmpeg tidak memiliki -filter_complex.");
  const next = [...args];
  next[index + 1] = appendFinalVideoFilter(next[index + 1], filter);
  return next;
}

export interface ApplySubtitlesContext {
  tmpDir: string;
  width: number;
  height: number;
  contentId: string;
  /** Media asset the output renders; its ready speech transcript is used when no edited lines exist. */
  assetId?: string | null;
  /** Where the rendered video starts in the source (Potong video, Reels Card): lines shift by it. */
  sourceStartSeconds?: number;
  /** The kept range when the video plays in pieces. */
  kept?: VideoTrimRange | null;
  loadTranscriptLines?: (contentId: string, assetId?: string | null) => Promise<TimedLine[] | null>;
}

async function loadReadySpeechLines(contentId: string, assetId?: string | null): Promise<TimedLine[] | null> {
  const [{ db, schema }, { and, desc, eq }] = await Promise.all([import("@ngomten/database"), import("drizzle-orm")]);
  const conditions = [eq(schema.transcripts.contentId, contentId), eq(schema.transcripts.kind, "speech"), eq(schema.transcripts.status, "ready")];
  if (assetId) conditions.push(eq(schema.transcripts.assetId, assetId));
  const [row] = await db.select({ lines: schema.transcripts.lines }).from(schema.transcripts).where(and(...conditions)).orderBy(desc(schema.transcripts.updatedAt)).limit(1);
  return (row?.lines as TimedLine[] | undefined) ?? null;
}

/**
 * Render hook: when `config.subtitles.enabled`, write `subtitles.ass` into the render temp dir
 * and burn it into the final `[out]` video of any layout. Returns args unchanged otherwise.
 */
export async function applySubtitles(args: string[], config: Record<string, any>, ctx: ApplySubtitlesContext): Promise<string[]> {
  const subtitles = config?.subtitles as SubtitleOutputConfig | undefined;
  if (!subtitles?.enabled) return args;
  let lines = sanitizeSubtitleLines(subtitles.lines);
  if (!lines.length) lines = sanitizeSubtitleLines(await (ctx.loadTranscriptLines ?? loadReadySpeechLines)(ctx.contentId, ctx.assetId));
  lines = subtitleLinesForOutput(lines, subtitles.offsetSeconds, ctx.sourceStartSeconds ?? 0, ctx.kept);
  if (!lines.length) {
    console.warn(`[subtitles] Subtitle aktif tetapi belum ada baris untuk konten ${ctx.contentId}; render tanpa subtitle.`);
    return args;
  }
  const assPath = path.join(ctx.tmpDir, "subtitles.ass");
  const document = buildAssDocument(lines, sanitizeSubtitleStyle(subtitles.style), {
    width: ctx.width,
    height: ctx.height,
    karaoke: Boolean(subtitles.karaoke),
    title: "Ngomten subtitles",
  });
  await fs.writeFile(assPath, document, "utf8");
  return withSubtitleFilter(args, assFilter(assPath, await getLibassFontsDir()));
}
