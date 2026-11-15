import { layersReelCardWindow, reelsInserts, resolveReelsCard, type ReelsCardConfig, type ReelsInsert } from "@mokusocial/template-engine";

/**
 * The Reels Card timeline under the preview (9 Nov 2026): a ruler of seconds, one track for the
 * card and one per Sisipan gambar, each a clip from its start to its end. Dragging a clip moves its
 * start, dragging an edge trims it; the maths here is pure (the component only draws and reads the
 * pointer), so it is tested on its own. Times are seconds, rounded to a tenth; "open end" means
 * "sampai akhir video" (duration null in the config).
 */
export interface TimelineClip {
  /** "card", "logo", the insert's id, "sub:<n>" for a subtitle line, "lyric:<n>" for a lyric line. */
  id: string;
  kind: "card" | "logo" | "insert" | "subtitle" | "lyric";
  /** Clips that share a row (every subtitle line on one "Subtitle" row); the id when absent. */
  row?: string;
  /** What selecting the clip selects in the editor (card-reels-edit parts; "subtitle:<n>", "lyric:<n>"). */
  part?: string;
  label: string;
  start: number;
  end: number;
  /** Shown until the video ends (duration null). */
  openEnd: boolean;
  /** The insert's image, for the clip's thumbnail. */
  thumb?: string;
}
export interface ClipTiming { start: number; duration: number | null }

/** The shortest clip (seconds). */
export const TIMELINE_MIN_LENGTH = 0.1;
/** Pixels per second: the strip fits the video when it can, else it scrolls. */
export const TIMELINE_SCALE = { min: 36, max: 140 } as const;
const round1 = (v: number) => Math.round(v * 10) / 10;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Zoom of the strip, as a multiple of the fitted scale: out to see more of a long video, in for fine timing. */
export const TIMELINE_ZOOM_STEPS = [0.25, 0.5, 1, 2, 4, 8] as const;
/** One zoom step in or out; it stops at the ends. */
export function stepTimelineZoom(current: number, direction: 1 | -1): number {
  const steps = [...TIMELINE_ZOOM_STEPS];
  if (direction > 0) return steps.find((step) => step > current + 1e-6) ?? steps[steps.length - 1];
  return [...steps].reverse().find((step) => step < current - 1e-6) ?? steps[0];
}

export function timelineScale(width: number, duration: number, zoom = 1): number {
  if (!(duration > 0) || !(width > 0)) return TIMELINE_SCALE.max;
  const fitted = clamp(width / duration, TIMELINE_SCALE.min, TIMELINE_SCALE.max);
  return zoom === 1 ? fitted : clamp(fitted * zoom, 2, 600);
}

/** Tick marks: the step that keeps labels at least 44 px apart, from 0 to the end (included when whole). */
export function timelineTicks(duration: number, pxPerSec: number): { step: number; ticks: number[] } {
  const step = [0.5, 1, 2, 5, 10, 15, 30, 60].find((s) => s * pxPerSec >= 44) ?? 60;
  const ticks: number[] = [];
  for (let t = 0; t <= duration + 1e-9; t = round1(t + step)) ticks.push(round1(t));
  return { step, ticks };
}

/** "2", "2,5", "1:05" for a tick. */
export function tickLabel(seconds: number): string {
  if (seconds >= 60) {
    const m = Math.floor(seconds / 60), s = Math.round(seconds - m * 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }
  return Number.isInteger(seconds) ? String(seconds) : String(seconds).replace(".", ",");
}

/** The clips of a Reels Card: the card (when shown), the logo row (when there is one), then the inserts in draw order. */
export function reelsTimelineClips(config: ReelsCardConfig, duration: number, assets: Array<{ id: string; storageKey?: string; originalFilename?: string | null }> = []): TimelineClip[] {
  const c = resolveReelsCard(config);
  const clips: TimelineClip[] = [];
  const end = (start: number, length: number | null) => (length === null ? duration : Math.min(duration, start + length));
  if (c.cardVisible) clips.push({ id: "card", kind: "card", part: "card", label: "Kartu", start: c.cardStartSeconds, end: end(c.cardStartSeconds, c.cardDurationSeconds), openEnd: c.cardDurationSeconds === null });
  if (c.logoType !== "none") clips.push({ id: "logo", kind: "logo", part: "logo", label: "Logo", start: c.logoStartSeconds, end: end(c.logoStartSeconds, c.logoDurationSeconds), openEnd: c.logoDurationSeconds === null });
  for (const [index, insert] of reelsInserts(c).entries()) {
    const asset = assets.find((item) => item.id === insert.assetId);
    clips.push({
      id: insert.id, kind: "insert", part: `insert:${insert.id}`, label: asset?.originalFilename || `Gambar ${index + 1}`,
      start: insert.start, end: end(insert.start, insert.duration), openEnd: insert.duration === null,
      thumb: asset?.storageKey ? `/api/storage/${asset.storageKey}` : undefined,
    });
  }
  return clips;
}

/** The row a clip is drawn on. */
export const clipRow = (clip: TimelineClip) => clip.row ?? clip.id;
/** The rows in order of first appearance, each with its clips. */
export function timelineRows(clips: TimelineClip[]): Array<{ row: string; kind: TimelineClip["kind"]; clips: TimelineClip[] }> {
  const rows: Array<{ row: string; kind: TimelineClip["kind"]; clips: TimelineClip[] }> = [];
  for (const clip of clips) {
    const row = clipRow(clip);
    const found = rows.find((item) => item.row === row);
    if (found) found.clips.push(clip);
    else rows.push({ row, kind: clip.kind, clips: [clip] });
  }
  return rows;
}

/** Timed text lines (subtitles, lyrics) as clips on one row, shown at line time + offset, cut at the video's end. */
export function timedLineClips(lines: Array<{ start: number; end: number; text: string }>, kind: "subtitle" | "lyric", duration: number, offset = 0): TimelineClip[] {
  const row = kind;
  return lines.map((line, index) => {
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const start = r2(Math.max(0, line.start + offset)), end = r2(Math.min(duration, line.end + offset));
    return { id: `${kind === "subtitle" ? "sub" : "lyric"}:${index}`, kind, row, part: `${kind}:${index}`, label: line.text.replace(/\s+/g, " ").trim() || `Baris ${index + 1}`, start, end: r2(Math.max(start + TIMELINE_MIN_LENGTH, end)), openEnd: false };
  }).filter((clip) => clip.start < duration);
}
/** The line index of a timed-text clip id ("sub:3" → 3), or null. */
export const timedLineIndex = (clipId: string): number | null => { const m = /^(?:sub|lyric):(\d+)$/.exec(clipId); return m ? Number(m[1]) : null; };
/** The lines with one line's timing written (clip time − offset, start before end, two decimals). */
export function applyTimedLineTiming<T extends { start: number; end: number }>(lines: T[], index: number, next: ClipTiming, offset = 0): T[] {
  const start = Math.max(0, Math.round((next.start - offset) * 100) / 100);
  const end = Math.round((start + Math.max(TIMELINE_MIN_LENGTH, next.duration ?? TIMELINE_MIN_LENGTH)) * 100) / 100;
  return lines.map((line, i) => (i === index ? { ...line, start, end } : line));
}

/** Times a dragged edge sticks to: the video's ends (and the kept part's), whole seconds when there is room, the other clips' edges. */
export function snapCandidates(clips: TimelineClip[], exceptId: string, duration: number, pxPerSec: number, extra: number[] = []): number[] {
  const times = new Set<number>([0, round1(duration), ...extra.map(round1)]);
  const every = pxPerSec >= 30 ? 1 : 5;
  for (let t = every; t < duration; t += every) times.add(t);
  for (const clip of clips) if (clip.id !== exceptId) { times.add(round1(clip.start)); times.add(round1(clip.end)); }
  return [...times];
}

/** `time`, or the candidate within `tolerance` seconds of it (the nearest). */
export function snapTime(time: number, candidates: number[], tolerance: number): number {
  let best = time, distance = tolerance;
  for (const candidate of candidates) {
    const d = Math.abs(candidate - time);
    if (d <= distance) { best = candidate; distance = d; }
  }
  return best;
}

const length = (clip: Pick<TimelineClip, "start" | "end">) => Math.max(TIMELINE_MIN_LENGTH, clip.end - clip.start);
/** A clip's config timing from its start and end: open when the end sits at the video's end. */
const timing = (start: number, end: number, duration: number, open: boolean): ClipTiming => ({ start: round1(start), duration: open || end >= duration - 1e-9 ? null : round1(Math.max(TIMELINE_MIN_LENGTH, end - start)) });

/**
 * The clip moved by `dt` seconds: its length kept (an open-ended clip keeps its end at the video's
 * end), inside the video, its start or end snapped to whichever candidate is nearer.
 */
export function moveClip(clip: TimelineClip, dt: number, duration: number, snaps: number[] = [], tolerance = 0, minStart = 0): ClipTiming {
  const len = clip.openEnd ? null : length(clip);
  const maxStart = Math.max(minStart, duration - (len ?? TIMELINE_MIN_LENGTH));
  let start = clamp(clip.start + dt, minStart, maxStart);
  if (tolerance > 0 && snaps.length) {
    const snappedStart = snapTime(start, snaps, tolerance);
    const end = len === null ? duration : start + len;
    const snappedEnd = snapTime(end, snaps, tolerance);
    if (snappedStart !== start && (snappedEnd === end || Math.abs(snappedStart - start) <= Math.abs(snappedEnd - end))) start = snappedStart;
    else if (snappedEnd !== end) start = snappedEnd - (len ?? 0);
    start = clamp(start, minStart, maxStart);
  }
  return { start: round1(start), duration: len === null ? null : round1(len) };
}

/** The clip's start dragged by `dt`: the end stays (an open end stays open). */
export function trimStart(clip: TimelineClip, dt: number, duration: number, snaps: number[] = [], tolerance = 0, minStart = 0): ClipTiming {
  const end = clip.openEnd ? duration : clip.end;
  let start = clamp(clip.start + dt, minStart, end - TIMELINE_MIN_LENGTH);
  if (tolerance > 0) start = clamp(snapTime(start, snaps, tolerance), minStart, end - TIMELINE_MIN_LENGTH);
  return clip.openEnd ? { start: round1(start), duration: null } : timing(start, end, duration, false);
}

/** The clip's end dragged by `dt`: an end at the video's end means "sampai akhir video". */
export function trimEnd(clip: TimelineClip, dt: number, duration: number, snaps: number[] = [], tolerance = 0): ClipTiming {
  let end = clamp(clip.end + dt, clip.start + TIMELINE_MIN_LENGTH, duration);
  if (tolerance > 0) end = clamp(snapTime(end, snaps, tolerance), clip.start + TIMELINE_MIN_LENGTH, duration);
  return timing(clip.start, end, duration, false);
}

/**
 * Potong video dragged on the video track: the kept part's start or end, in the video's seconds
 * (REELS_TRIM_MIN apart at least; an end at the video's end means "to the end", null).
 */
export function trimVideo(range: { start: number; end: number }, edge: "start" | "end", dt: number, sourceDuration: number, snaps: number[] = [], tolerance = 0): { mediaTrimStart: number; mediaTrimEnd: number | null } {
  const min = 0.5;
  if (edge === "start") {
    let start = clamp(range.start + dt, 0, range.end - min);
    if (tolerance > 0) start = clamp(snapTime(start, snaps, tolerance), 0, range.end - min);
    return { mediaTrimStart: round1(start), mediaTrimEnd: range.end >= sourceDuration - 1e-9 ? null : round1(range.end) };
  }
  let end = clamp(range.end + dt, range.start + min, sourceDuration);
  if (tolerance > 0) end = clamp(snapTime(end, snaps, tolerance), range.start + min, sourceDuration);
  return { mediaTrimStart: round1(range.start), mediaTrimEnd: end >= sourceDuration - 1e-9 ? null : round1(end) };
}

/** The config with one clip's timing written: the card's seconds, the logo's, or the insert's. */
export function applyClipTiming(config: ReelsCardConfig, clipId: string, next: ClipTiming): ReelsCardConfig {
  if (clipId === "card") return { ...config, cardStartSeconds: next.start, cardDurationSeconds: next.duration };
  if (clipId === "logo") return { ...config, logoStartSeconds: next.start, logoDurationSeconds: next.duration };
  return { ...config, inserts: reelsInserts(config).map((insert: ReelsInsert) => (insert.id === clipId ? { ...insert, start: next.start, duration: next.duration } : insert)) };
}

/** The config without the insert a clip stands for (Delete on its clip); null when the clip is not an insert (the card and the logo are hidden in their panels, not deleted). */
export function removeClip(config: ReelsCardConfig, clipId: string): ReelsCardConfig | null {
  const inserts = reelsInserts(config);
  return inserts.some((insert: ReelsInsert) => insert.id === clipId) ? { ...config, inserts: inserts.filter((insert: ReelsInsert) => insert.id !== clipId) } : null;
}

/**
 * A builder reel's floating card as a clip (Waktu kartu: config.layerCardStart / layerCardDuration).
 * `hasCard` says whether the design has a floating card at all (layersReelCard). The card shows
 * for the whole video unless a time is set; a start past the video's end draws at the end.
 */
export function layerCardClips(config: Record<string, unknown> | null | undefined, duration: number, hasCard: boolean): TimelineClip[] {
  if (!hasCard) return [];
  const shown = layersReelCardWindow(config, duration);
  const open = config?.layerCardDuration == null || !(Number(config.layerCardDuration) > 0);
  return [{ id: "card", kind: "card", part: "kartu", label: "Kartu", start: shown ? shown.start : 0, end: shown ? shown.end : duration, openEnd: shown ? open && shown.end >= duration && shown.start < duration : true }];
}

/** The config with the builder reel's card time written. */
export const applyLayerCardTiming = <T extends Record<string, unknown>>(config: T, next: ClipTiming): T & { layerCardStart: number; layerCardDuration: number | null } =>
  ({ ...config, layerCardStart: next.start, layerCardDuration: next.duration });

/**
 * Whether the timeline starts as one summary row: on a phone when it has more than three rows,
 * and on a short screen (a 720 px laptop) whenever there is more than one row, so the rows do not
 * take the preview's height. The fold button opens it again.
 */
export function timelineStartsFolded(rowCount: number, viewport: { width: number; height: number }): boolean {
  if (viewport.width <= 767) return rowCount > 3;
  return viewport.height <= 760 && rowCount > 1;
}
