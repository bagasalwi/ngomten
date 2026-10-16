import { REELS_DESIGN_FIELDS, reelsClips, reelsDesignParts, type ReelsDesignConfig, type ReelsDesignKind, type ReelsDesignPart } from "@mokusocial/template-engine";
import { SNAP, createSelection, sizeClamp, type SizeSpec } from "./element-edit";

/**
 * Select, move and resize for the reels designs' preview (ReelsDesignPreview). Every part moves and
 * sizes existing config keys (reelsDesignParts), so a drag only writes those keys and the renderer
 * draws the same thing.
 */
export const reelsDesignSelection = createSelection<string>();

const range = (kind: ReelsDesignKind, key: string) => {
  const field = REELS_DESIGN_FIELDS[kind].find((f) => f.key === key);
  return { min: field?.min ?? -Infinity, max: field?.max ?? Infinity };
};
const clamp = (value: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, value)));
/** Offsets from the centre line snap back to it within SNAP px; absolute positions do not. */
const CENTRED_X = new Set(["logoX", "boxX", "frameAX", "frameBX", "headlineX", "cardX", "vsX"]);

/** Which part an inspector group edits. */
export function reelsDesignPartForGroup(kind: ReelsDesignKind, group: string): string | null {
  if (group === "Logo") return "logo";
  if (kind === "quote") return group === "Video" || group === "Latar" ? "media" : group === "Kutipan" || group === "Teks tambahan" ? "text" : group === "Footer" ? "footer" : null;
  if (kind === "compare") return ({ "Media A": "frameA", "Media B": "frameB", Judul: "headline", Label: "labelA", VS: "vs", Keterangan: "caption" } as Record<string, string>)[group] ?? null;
  return ({ Video: "media", Kartu: "card", "Teks fakta": "card", Footer: "footer" } as Record<string, string>)[group] ?? null;
}

/** The size control of a part, in SelectionBar / element-edit terms. */
export const reelsPartSizeSpec = (part: ReelsDesignPart): SizeSpec => ({ ...part.size });

/** The config patch for a part moved by (dx, dy) export px from `from` (its keys' values at the start). */
export function reelsDesignDragPatch(kind: ReelsDesignKind, part: ReelsDesignPart, from: Record<string, number>, dx: number, dy: number): Record<string, number> {
  const patch: Record<string, number> = {};
  if (part.x) {
    const r = range(kind, part.x);
    let x = clamp(from[part.x] + dx, r.min, r.max);
    if (CENTRED_X.has(part.x) && Math.abs(x) < SNAP) x = 0;
    patch[part.x] = x;
  }
  if (part.y) {
    const r = range(kind, part.y);
    patch[part.y] = clamp(from[part.y] + (part.invertY ? -dy : dy), r.min, r.max);
  }
  return patch;
}

/**
 * A size change: the size key, and for a frame its height in proportion (the frame keeps its
 * aspect). Pointer values are whole pixels (or hundredths for a scale).
 */
export function reelsDesignSizePatch(kind: ReelsDesignKind, part: ReelsDesignPart, c: ReelsDesignConfig, value: number): Record<string, number> {
  const spec = reelsPartSizeSpec(part);
  const size = sizeClamp({ ...spec, step: spec.unit === "px" ? (part.aspectKey ? 2 : 1) : 0.01 }, value);
  const patch: Record<string, number> = { [spec.key]: size };
  if (part.aspectKey) {
    const r = range(kind, part.aspectKey);
    const ratio = Number(c[part.aspectKey]) / Math.max(1, Number(c[spec.key]));
    patch[part.aspectKey] = Math.min(r.max, Math.max(r.min, 2 * Math.round((size * ratio) / 2)));
  }
  return patch;
}

/** A frame's height from a bottom-edge drag (even pixels, inside its range). */
export function reelsDesignEdgePatch(kind: ReelsDesignKind, part: ReelsDesignPart, from: number, dy: number): Record<string, number> {
  if (!part.edge) return {};
  const r = range(kind, part.edge.key);
  return { [part.edge.key]: Math.min(r.max, Math.max(r.min, 2 * Math.round((from + dy) / 2))) };
}

/** CSS for a clip's media: cover the frame, focus point, zoom about the focus (the ffmpeg crop). */
export function reelsClipMediaStyle(clip: { focusX: number; focusY: number; zoom: number }): string {
  return `position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:${clip.focusX}% ${clip.focusY}%;transform:scale(${clip.zoom});transform-origin:${clip.focusX}% ${clip.focusY}%;display:block`;
}

export { reelsClips, reelsDesignParts };
