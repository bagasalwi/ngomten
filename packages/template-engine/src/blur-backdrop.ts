/**
 * The blurred copy of a video behind its fitted foreground (Reels Card, Music, Reels designs,
 * Classic White's blur backdrop). A box blur at full 1080 × 1920 is the slowest filter of a render;
 * a strong blur looks the same drawn at a quarter (radius ≥ 8) or half (radius 4–7) of the size and
 * scaled back up (measured on a 1080p clip: SSIM 0.992 against the full-size blur), so it is.
 * A light blur stays full size: shrinking alone would already blur more than asked.
 */
export function blurBackdropFilter(radius: number, power = 2, width = 1080, height = 1920, scaleFlags = ""): string {
  const r = Math.max(1, Math.round(radius));
  const factor = r >= 8 ? 4 : r >= 4 ? 2 : 1;
  const flags = scaleFlags ? `:flags=${scaleFlags}` : "";
  if (factor === 1) return `scale=${width}:${height}:force_original_aspect_ratio=increase${flags},crop=${width}:${height},boxblur=${r}:${power}`;
  const w = even(width / factor), h = even(height / factor);
  return `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},boxblur=${Math.max(1, Math.round(r / factor))}:${power},scale=${width}:${height}:flags=bilinear`;
}

const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);
