import { reelPieces, reelSecond, sourceSecond } from "@ngomten/template-engine/src/media-pieces";

/**
 * Playback of what a reel keeps of its video (Potong video, Belah klip) in the previews. The player
 * runs on the source video's clock, as the panels and the timeline do; what a design draws over the
 * reel's own length (a progress bar, facts that change) and the playback bar read the reel's clock.
 */
export interface KeptRange { start: number; end: number; duration: number; pieces?: Array<{ start: number; end: number }> }

const NEAR = 0.05;
/** How far past a piece's end the player can be when somebody looks (a slow frame, a coarse timeupdate). */
const OVERRUN = 0.6;

/** The reel's second at the video's second `time`. */
export const reelClock = (time: number, range: KeptRange) => reelSecond(time, range);
/** The video's second at the reel's second `time`. */
export const sourceClock = (time: number, range: KeptRange) => sourceSecond(time, range);

const parts = (range: KeptRange) => range.pieces ?? [range];
export const inKept = (time: number, range: KeptRange) => parts(range).some((p) => time >= p.start - NEAR && time <= p.end + NEAR);
/** `time`, or where the reel goes on when that second is not in it. */
export const intoKept = (time: number, range: KeptRange) => (parts(range).some((p) => time >= p.start && time <= p.end) ? time : sourceSecond(reelSecond(time, range), range));

/** Follows the piece being played: the same second can end one piece and lie inside another. */
export function keptPlayer() {
  let at = 0;
  const under = (time: number, range: KeptRange) => {
    const list = parts(range);
    const inside = list.findIndex((p) => time >= p.start - 0.001 && time < p.end);
    return inside >= 0 ? inside : list.findIndex((p) => time >= p.start - NEAR && time <= p.end + NEAR);
  };
  return {
    /** The last `next` went from the reel's end back to its start. */
    wrapped: false,
    /** The playhead was put at `time` (a second of the video). */
    moved(time: number, range: KeptRange) { at = Math.max(0, under(time, range)); },
    /** Where playback must jump at `time`, or null when it may go on. */
    next(time: number, range: KeptRange, sourceDuration: number): number | null {
      const list = parts(range);
      this.wrapped = false;
      if (at >= list.length) at = 0;
      const piece = list[at], toEnd = piece.end >= sourceDuration - NEAR;
      if (time >= piece.start - NEAR && time < piece.end) return null;
      // The element's own `loop` may already have gone back to 0 at the video's end.
      const over = (time >= piece.end && time < piece.end + OVERRUN) || (toEnd && time < OVERRUN && piece.start > OVERRUN);
      if (!over) {
        const elsewhere = under(time, range);
        if (elsewhere >= 0) { at = elsewhere; return null; }
        const to = intoKept(time, range);
        this.moved(to, range);
        return to;
      }
      // A video used to its very end, in one piece, loops by itself.
      if (list.length === 1 && toEnd && !range.start) return null;
      at = (at + 1) % list.length;
      this.wrapped = at === 0;
      return list[at].start;
    },
    /** The reel's second at `time`, in the piece being played. */
    reel(time: number, range: KeptRange): number {
      const piece = reelPieces(range)[at] ?? reelPieces(range)[0];
      return Math.max(piece.at, Math.min(piece.at + piece.end - piece.start, piece.at + time - piece.start));
    },
  };
}

/** Calls back on every frame while the video plays: a cut is met on time, where `timeupdate` comes four times a second. */
export function frameClock(node: HTMLVideoElement, onframe: () => void) {
  let frame = 0, call = onframe;
  const tick = () => { frame = 0; call(); if (!node.paused) frame = requestAnimationFrame(tick); };
  const start = () => { if (!frame) frame = requestAnimationFrame(tick); };
  node.addEventListener("play", start);
  if (!node.paused) start();
  return { update(next: () => void) { call = next; }, destroy() { cancelAnimationFrame(frame); node.removeEventListener("play", start); } };
}
