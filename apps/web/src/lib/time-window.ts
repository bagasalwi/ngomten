/**
 * Mulai–Selesai: the one way the panels give a time on the video (the card, the logo, an insert,
 * a builder reel's floating card). The config keeps a start and a length (null = to the video's
 * end, "Sampai akhir video"); the fields show the start and the end, like a clip on the timeline
 * and like Potong video's Dari–Sampai. Seconds, to a tenth.
 */
export interface TimeWindow { start: number; duration: number | null }

const round1 = (value: number) => Math.round(value * 10) / 10;
const MAX = 180, SHORTEST = 0.1;

/** The end to show: the start plus the length; for an open end, where it would be once unticked. */
export const windowEnd = (window: TimeWindow, fallback: number) => round1(window.start + (window.duration ?? fallback));

/** A new end: the start stays, the length follows (never under the shortest window). */
export const withEnd = (window: TimeWindow, end: number): TimeWindow =>
  ({ start: window.start, duration: Math.max(SHORTEST, round1(Math.min(MAX, end) - window.start)) });

/** A new start: the end stays, so the length follows; an open end stays open. */
export function withStart(window: TimeWindow, start: number): TimeWindow {
  const from = round1(Math.min(MAX, Math.max(0, start)));
  if (window.duration === null) return { start: from, duration: null };
  return { start: from, duration: Math.max(SHORTEST, round1(window.start + window.duration - from)) };
}

/** "Sampai akhir video" ticked or unticked. */
export const withUntilEnd = (window: TimeWindow, on: boolean, fallback: number): TimeWindow => ({ start: window.start, duration: on ? null : fallback });
