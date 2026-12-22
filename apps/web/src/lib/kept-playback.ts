/**
 * Playback inside the kept part of a video (Potong video) in the reel previews. The player runs on
 * the source video's clock, as the panels and the timeline do; what a design draws over the reel's
 * own length (a progress bar, facts that change) reads the reel's clock, which starts at the cut.
 */
export interface KeptRange { start: number; end: number; duration: number }

/** Where playback must jump at `time`, or null when it may go on: the kept part loops. */
export function keptJump(time: number, range: KeptRange, sourceDuration: number): number | null {
  if (time < range.start - 0.05) return range.start;
  // A video used to its very end loops by itself (the element's `loop`).
  return time >= range.end && range.end < sourceDuration - 0.05 ? range.start : null;
}

/** The reel's second at the video's second `time`. */
export const reelClock = (time: number, range: KeptRange) => Math.max(0, Math.min(range.duration, time - range.start));
/** The video's second at the reel's second `time`. */
export const sourceClock = (time: number, range: KeptRange) => Math.min(range.end, range.start + Math.max(0, time));
