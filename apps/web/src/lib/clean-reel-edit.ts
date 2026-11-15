import { cleanReelFrame, resolveCleanReel } from "@mokusocial/template-engine";

/**
 * Moving the video box of Kutipan + Gambar (reel) in the preview. The template places everything
 * else, and the box only moves up and down: its top is the one position the design has, kept per
 * frame (9:16 `mediaTop`, 4:5 `mediaTop45`), the same value the panel's "Posisi video" sets.
 */
export const cleanReelTop = (config: Record<string, any>): number => Number(resolveCleanReel(config)[cleanReelFrame(config).topKey]);

/** The patch for the box moved by `dy` export px from top `from`: inside the frame's range, on an even row (the render overlays the video on even rows). */
export function cleanReelMovePatch(config: Record<string, any>, from: number, dy: number): Record<string, number> {
  const frame = cleanReelFrame(config);
  const top = Math.round((from + dy) / 2) * 2;
  return { [frame.topKey]: Math.min(frame.top.max, Math.max(frame.top.min, top)) };
}
