import {
  isExtraBinding, layerDocPage, layerDocSize, moveLayers, partOfLayer, patchLayers, scaleLayers, stretchLayer,
  type Layer, type LayerDoc,
} from "@mokusocial/template-engine";

/**
 * The canvas of a builder design inside the content editors (LayerCanvas.svelte): what can be
 * grabbed, where a dragged layer snaps, and what a handle does. Pure, so it is tested on its own;
 * the component only draws and reads the pointer. The rules are the element panels' own
 * (LayerElementControls): a glass card moves and scales with what sits on it, a boxed video or
 * photo changes its height and what is below follows (Tinggi), other things scale around their
 * top middle (Ukuran), a text keeps its type size and changes its width. The snap helpers are
 * the template builder's too (LayerBuilder).
 */
export type CanvasGuide = { axis: "x" | "y"; v: number };
export type CanvasHandle = "s" | "se" | "e" | "w";
type Size = { width: number; height: number };
type Boxed = Pick<Layer, "id" | "x" | "y" | "w" | "h" | "hidden" | "rot">;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(Math.max(min, max), value));
/** A layer that covers (nearly) the whole frame: the background, a full-frame video or photo. */
const fillsFrame = (l: Pick<Layer, "w" | "h">, size: Size) => l.w >= size.width * 0.95 && l.h >= size.height * 0.95;

/** Whether the layer can be dragged on the canvas (not the background, a full-frame picture, a hidden or a locked layer). */
export const canvasMovable = (l: Layer, size: Size) => !l.hidden && !l.locked && l.type !== "backdrop" && !fillsFrame(l, size);

/** Why a layer cannot be dragged on the canvas, in words for its user; empty for a layer that can (and for a hidden one, which is not there to pull). */
export function canvasFixedNote(l: Layer, size: Size): string {
  if (l.hidden || canvasMovable(l, size)) return "";
  if (l.locked) return `${l.name} dikunci. Buka kuncinya di Urutan lapisan untuk menggesernya.`;
  return `${l.name} mengisi seluruh bingkai, jadi tidak bisa digeser.`;
}

/** The handles a selected layer shows: height for a boxed video or photo, the two sides for a text, the corner for other things. */
export function canvasHandles(l: Layer, size: Size): CanvasHandle[] {
  if (!canvasMovable(l, size) || l.rot) return [];
  if (l.type === "video" || l.type === "image") return ["s"];
  return l.type === "text" ? ["w", "e"] : ["se"];
}

/** Where edges and middles stick: the frame's edges and middle, and those of the other visible, unrotated layers. */
export function snapTargets(layers: readonly Boxed[], skip: Iterable<string>, size: Size): { xs: number[]; ys: number[] } {
  const skipped = new Set(skip);
  const xs = [0, size.width / 2, size.width], ys = [0, size.height / 2, size.height];
  for (const o of layers) {
    if (skipped.has(o.id) || o.hidden || o.rot) continue;
    xs.push(o.x, o.x + o.w / 2, o.x + o.w);
    ys.push(o.y, o.y + o.h / 2, o.y + o.h);
  }
  return { xs, ys };
}

/** The smallest step that puts one of `values` on one of `targets`, within `threshold`; null when none is in reach. */
export function nearestSnap(values: readonly number[], targets: readonly number[], threshold: number): { d: number; t: number } | null {
  let hit: { d: number; t: number } | null = null;
  for (const v of values) for (const t of targets) {
    const d = t - v;
    if (Math.abs(d) <= threshold && (!hit || Math.abs(d) < Math.abs(hit.d))) hit = { d, t };
  }
  return hit;
}

/**
 * The layers that move and scale with a layer: a glass card's whole part (unless untied); the
 * whole part too when the layer is the only thing on its glass (the logo in its capsule is one
 * object); else the layer alone (a text on a card moves within the card).
 */
export function canvasMates(doc: LayerDoc, pageId: unknown, l: Layer, alone = false): string[] {
  if (alone) return [l.id];
  const part = partOfLayer(doc, pageId, l.id);
  if (l.type === "glass" || part.length < 2) return l.type === "glass" ? part : [l.id];
  const members = layerDocPage(doc, pageId).layers.filter((item) => part.includes(item.id));
  const content = members.filter((item) => item.type !== "glass");
  return members.length > content.length && content.length === 1 ? part : [l.id];
}

/**
 * The design with a layer dragged by (dx, dy) from where `doc` has it (export px). Its middle
 * stays inside the frame; within `threshold` its edges and middle snap to the frame and the other
 * layers, and the lines it snapped to are returned as guides.
 */
export function dragLayer(doc: LayerDoc, pageId: unknown, layerId: string, dx: number, dy: number, options: { threshold: number; alone?: boolean }): { doc: LayerDoc; guides: CanvasGuide[] } {
  const size = layerDocSize(doc), layers = layerDocPage(doc, pageId).layers;
  const layer = layers.find((l) => l.id === layerId);
  if (!layer || !canvasMovable(layer, size)) return { doc, guides: [] };
  const ids = canvasMates(doc, pageId, layer, options.alone);
  let x = clamp(layer.x + dx, -layer.w / 2, size.width - layer.w / 2), y = clamp(layer.y + dy, -layer.h / 2, size.height - layer.h / 2);
  const guides: CanvasGuide[] = [];
  if (options.threshold > 0 && !layer.rot) {
    const { xs, ys } = snapTargets(layers, ids, size);
    const bx = nearestSnap([x, x + layer.w / 2, x + layer.w], xs, options.threshold), by = nearestSnap([y, y + layer.h / 2, y + layer.h], ys, options.threshold);
    if (bx) { x += bx.d; guides.push({ axis: "x", v: bx.t }); }
    if (by) { y += by.d; guides.push({ axis: "y", v: by.t }); }
  }
  const moveX = Math.round(x - layer.x), moveY = Math.round(y - layer.y);
  return { doc: moveX || moveY ? moveLayers(doc, pageId, ids, moveX, moveY) : doc, guides };
}

/** The design with a handle of a layer dragged by (dx, dy) from where `doc` has it (export px). */
export function resizeLayer(doc: LayerDoc, pageId: unknown, layerId: string, handle: CanvasHandle, dx: number, dy: number, alone = false): LayerDoc {
  const layer = layerDocPage(doc, pageId).layers.find((l) => l.id === layerId);
  if (!layer) return doc;
  if (handle === "s") return stretchLayer(doc, pageId, layerId, Math.max(40, layer.h + dy));
  if (handle === "se") return layer.w > 0 ? scaleLayers(doc, pageId, canvasMates(doc, pageId, layer, alone), clamp((layer.w + 2 * dx) / layer.w, 1 / 3, 3), "top") : doc;
  const MIN = 80;
  if (handle === "e") return patchLayers(doc, pageId, [layerId], { w: Math.max(MIN, Math.round(layer.w + dx)) });
  const w = Math.max(MIN, Math.round(layer.w - dx));
  return patchLayers(doc, pageId, [layerId], { x: Math.round(layer.x + layer.w - w), w });
}

/** The text a text or category layer shows, from the content's fields (finds the panel field for typing in place). */
export function layerEditText(l: Pick<Layer, "type" | "bind" | "text">, config: Record<string, unknown>): string {
  const field = (key: string) => (typeof config[key] === "string" ? (config[key] as string) : "");
  if (l.type === "badge") return field("category");
  if (l.bind === "title") return field("headline");
  if (l.bind === "source") return field("source");
  if (l.bind === "subtitle") return field("subtitle");
  if (isExtraBinding(String(l.bind))) return field(String(l.bind)).trim() ? field(String(l.bind)) : l.text;
  return l.text || "";
}

export type CanvasTool = "smaller" | "bigger" | "color" | "align" | "type" | "light" | "dark" | "hide";
/** The colours the small bar offers for a text (the panel has the full picker). */
export const CANVAS_TEXT_COLORS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "#FFFFFF", label: "Putih" }, { value: "#171717", label: "Hitam" }, { value: "#FFE86A", label: "Kuning" },
];

/**
 * The tools of the small bar over a selected element: the few things changed most often, the same
 * changes the element's panel makes. The video and anything that fills the frame get none.
 */
export function canvasTools(l: Layer, size: Size): CanvasTool[] {
  if (!canvasMovable(l, size) || l.type === "video") return [];
  if (l.type === "text") return ["smaller", "bigger", "color", "align", "type", "hide"];
  if (l.type === "badge") return ["smaller", "bigger", "type", "hide"];
  if (l.type === "glass") return ["light", "dark", "hide"];
  return ["hide"];
}

/** What a tool changes on the layer; nothing for "type" (it opens typing in place). */
export function canvasToolPatch(l: Layer, tool: CanvasTool, value?: string): Partial<Layer> {
  if (tool === "bigger") return { size: Math.min(400, l.size + 4) };
  if (tool === "smaller") return { size: Math.max(12, l.size - 4) };
  if (tool === "align") return { align: l.align === "left" ? "center" : l.align === "center" ? "right" : "left" };
  if (tool === "color") return value ? { color: value } : {};
  if (tool === "light") return { fill: "#FFFFFF", tint: Math.min(l.tint, 0.3) || 0.2 };
  if (tool === "dark") return { fill: "#101014", tint: Math.max(l.tint, 0.6) };
  if (tool === "hide") return { hidden: true };
  return {};
}

/**
 * Where the small bar goes, in export px (its top left corner's top, and the x of its middle):
 * above the element's part (the card a text sits on), so it never covers the rest of that card;
 * under the part when there is no room above. Its middle follows the element, inside the frame.
 */
export function canvasBarPlace(doc: LayerDoc, pageId: unknown, l: Layer, size: Size): { left: number; top: number } {
  const part = partOfLayer(doc, pageId, l.id);
  const members = layerDocPage(doc, pageId).layers.filter((item) => part.includes(item.id) && !item.hidden);
  const boxes = members.length ? members : [l];
  const top = Math.min(...boxes.map((item) => item.y)), bottom = Math.max(...boxes.map((item) => item.y + item.h));
  const BAR = 162, GAP = 66, HALF = 300;
  return {
    left: Math.round(clamp(l.x + l.w / 2, HALF, size.width - HALF)),
    top: Math.round(top >= BAR + 38 ? top - BAR : Math.min(size.height - 140, bottom + GAP)),
  };
}

/** A page's layers as a layer list shows them: the top one first. */
export const layerOrderList = (doc: LayerDoc, pageId: unknown): Layer[] => [...layerDocPage(doc, pageId).layers].reverse();

/**
 * The design with a layer one step forward (towards the top, direction 1) or backward (-1) on its
 * page. The same design when the layer is already at that end, or is not on the page.
 */
export function moveLayerOrder(doc: LayerDoc, pageId: unknown, layerId: string, direction: 1 | -1): LayerDoc {
  const layers = layerDocPage(doc, pageId).layers;
  const from = layers.findIndex((l) => l.id === layerId), to = from + direction;
  if (from < 0 || to < 0 || to >= layers.length) return doc;
  const next = [...layers];
  [next[from], next[to]] = [next[to], next[from]];
  const id = typeof pageId === "string" ? pageId : "";
  const page = id ? doc.pages?.find((p) => p.id === id) : undefined;
  return page ? { ...doc, pages: doc.pages!.map((p) => (p === page ? { ...p, layers: next } : p)) } : { ...doc, layers: next };
}
