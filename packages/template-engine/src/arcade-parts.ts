import { escapeEditorialText as esc } from "./editorial-designs";
import { imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";
import type { WorkspaceBrand } from "./brand";
import type { FamilyRow } from "./cahaya-templates";
import { pixelSteps, type ArcadeStyle } from "./arcade-templates";
import { t, u } from "./light-effects";

/**
 * The pieces every Arcade screen is built from: pixel borders and pictures, the photo that breaks
 * up into pixels, bars of segments, the dialog box with its label and the menu cursor.
 */
export const INK = "12,13,13";
export const crop = (value?: number) => (Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50);
/** A pixel border: the box's own colour one step out on each side, the corners left open. */
export const pixelBorder = (color: string) => `box-shadow:0 ${u(-8)} 0 0 ${color},0 ${u(8)} 0 0 ${color},${u(-8)} 0 0 0 ${color},${u(8)} 0 0 0 ${color}`;
export const pixels = (path: string, box: string, width: number, height: number, color: string) =>
  `<svg viewBox="0 0 ${box}" width="${width}" height="${height}" style="display:block;width:${u(width)};height:${u(height)}" shape-rendering="crispEdges" aria-hidden="true"><path d="${path}" fill="${color}"></path></svg>`;
export const CURSOR = pixels("M0 0h1v7h-1zM1 1h1v5h-1zM2 2h1v3h-1zM3 3h1v1h-1z", "4 7", 32, 56, "#EEFF33");

/**
 * The dissolve: the photo's lower edge breaks up into the page's near-black in 24 px cells, an
 * ordered (Bayer) dither eight cells wide, one byte per row, thicker with every row.
 */
const DISSOLVE = {
  tinggi: [0x80, 0, 0x20, 0, 0x8a, 0, 0xaa, 0, 0xaa, 0x54, 0xaa, 0x55, 0xee, 0x55, 0xbb, 0x55, 0xff, 0xdd, 0xff, 0xf7],
  pendek: [0x80, 0, 0x22, 0, 0xaa, 0x55, 0xaa, 0x55, 0xff, 0xd5, 0xff, 0xf7],
} as const;
const CELLS = 45;
export function pixelDissolve(size: keyof typeof DISSOLVE, top: number): string {
  const rows = DISSOLVE[size];
  const path = rows.map((byte, y) => {
    let row = "";
    for (let x = 0; x < CELLS; x++) {
      const start = x;
      while (x < CELLS && byte & (0x80 >> (x % 8))) x++;
      if (x > start) row += `M${start} ${y}h${x - start}v1h-${x - start}z`;
    }
    return row;
  }).join("");
  return `<svg class="larut" viewBox="0 0 ${CELLS} ${rows.length}" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true" style="top:${u(top)};height:${u(rows.length * 24)}"><path d="${path}" fill="#0C0D0D"></path></svg>`;
}
/** The dissolve and the solid page under it. */
export const dissolveInto = (size: keyof typeof DISSOLVE, top: number, height = 1440) => {
  const end = top + DISSOLVE[size].length * 24 - 1;
  return pixelDissolve(size, top) + `<div class="padat" aria-hidden="true" style="top:${u(end)};height:${u(height - end)}"></div>`;
};

/** What a screen draws with. */
export interface ArcadeScreen {
  s: ArcadeStyle;
  slots: SlideSlots;
  tile: string;
  photos: { main: ArcadePhoto; second: ArcadePhoto };
  headline: string;
  summary: string;
  badge: string;
  source: string;
  extra: string;
  number: string;
  rows: (max: number) => FamilyRow[];
  itemNumber: number;
  slideNumber: number;
  slideCount: number;
  mascot: (pose: string) => string;
  mascotName: string;
  brand?: WorkspaceBrand;
}
export interface ArcadePhoto { url: string; x?: number; y?: number; slot: "image" | "secondaryImage"; label: string }
export interface ArcadeDrawing {
  /** Behind the logo and the tile, back to front. */
  layers: string;
  copy: string;
  css?: string;
  /** Replaces the rubrik's tile ("Level 1"); "" hides it. */
  tag?: string;
  /** Reels covers: the logo in the middle, no tile, 1920 px high. */
  reels?: boolean;
}

export function photoBox(screen: ArcadeScreen, box: { left?: number; top: number; width?: number; height: number; position?: [number, number]; hint?: string }, photo = screen.photos.main): string {
  const [x, y] = box.position || [50, 50];
  const position = `${photo.x === undefined ? x : crop(photo.x)}% ${photo.y === undefined ? y : crop(photo.y)}%`;
  return `<div class="photo${photo.url ? "" : " empty"}"${slideSlotAttrs(screen.slots, photo.slot, photo.label, !photo.url)} style="left:${u(box.left ?? 0)};top:${u(box.top)};width:${u(box.width ?? 1080)};height:${u(box.height)}">${photo.url
    ? `<img src="${esc(photo.url)}" alt="" style="object-position:${position}">`
    : screen.slots.on ? imageSlotPlaceholder(true, box.hint || `left:0;right:0;top:${u(200)};height:${u(Math.min(360, box.height - 300))}`, "lg") : ""}</div>`;
}
/** Graph paper: the screens without a photo; `glow` colours the page from the bottom. */
export const gridPaper = (glow?: { color: string; alpha: number; top: number; height: number }) =>
  `<div class="kertas" aria-hidden="true"></div>${glow ? `<div class="kertas__cahaya" aria-hidden="true" style="top:${u(glow.top)};height:${u(glow.height)};background:linear-gradient(180deg,rgba(${glow.color},0) 0%,rgba(${glow.color},${glow.alpha}) 100%)"></div>` : ""}`;
export const mascotImage = (src: string, box: { left: number; top: number; size: number }) =>
  src ? `<img class="tokoh" src="${esc(src)}" alt="" style="left:${u(box.left)};top:${u(box.top)};width:${u(box.size)};height:${u(box.size)}">` : "";

/** A row of `count` segments, the first `lit` in `color`. */
export function segments(count: number, lit: number, box: { width: number; height: number; gap: number }, color: string, off = "rgba(255,255,250,.18)"): string {
  const each = (box.width - box.gap * (count - 1)) / count;
  const cells = Array.from({ length: count }, (_, i) => `<i style="left:${+((i * (each + box.gap)) / box.width * 100).toFixed(4)}%;width:${+(each / box.width * 100).toFixed(4)}%;background:${i < lit ? color : off}"></i>`).join("");
  return `<div class="bar" data-isi="${lit}/${count}" style="width:${u(box.width)};height:${u(box.height)}">${cells}</div>`;
}
/** The white pixel box a screen's texts sit in. */
export const panel = (box: { left: number; top: number; width: number; height: number }) =>
  `<div class="panel teks" aria-hidden="true" style="left:${u(box.left)};top:${u(box.top)};width:${u(box.width)};height:${u(box.height)}"></div>`;
/** A text box in the pixel face's steps (`size` is its largest type); `size` 0 shrinks smoothly. */
export function textBox(place: { left: number; right?: number; width?: number; top: number; height: number }, size: number, inner: string, cls = ""): string {
  const css = (["left", "right", "width", "top", "height"] as const).filter((key) => place[key] !== undefined).map((key) => `${key}:${u(place[key]!)}`).join(";");
  return `<div class="kotak teks${cls ? ` ${cls}` : ""}" data-fit${size ? ` data-steps="${pixelSteps(size)}"` : ""} style="${css}"><div>${inner}</div></div>`;
}
export const title = (screen: ArcadeScreen, size: number, lineHeight = 0.74) => `<h1 class="hl headline" style="font-size:${t(size)};line-height:${lineHeight}">${screen.headline}</h1>`;
/** A name on a coloured label, on the edge of a box. */
export const label = (text: string, box: { left: number; top: number }, color: string, cls = "summary sm") => (text
  ? `<div class="label" data-fit style="left:${u(box.left)};top:${u(box.top)}"><div><span class="nama ${cls}"${color === "#EEFF33" ? "" : ` style="background:${color};${pixelBorder(color)}"`}>${text}</span></div></div>`
  : "");
export const arrow = (left: number, top: number, color = "#EEFF33") => `<div class="kursor teks" style="left:${u(left)};top:${u(top)}">${pixels("M0 0h7v1h-7zM1 1h5v1h-5zM2 2h3v1h-3zM3 3h1v1h-1z", "7 4", 56, 32, color)}</div>`;
export const footLine = (left: string, right: string) => (left || right
  ? `<div class="kaki" data-fit><div><span class="asal">${esc(left)}</span><span class="src source">${esc(right)}</span></div></div>`
  : "");
/** A carousel's place: "2/5" and one segment per page. */
export const progress = (screen: ArcadeScreen) => (screen.slideCount > 1
  ? `<div class="maju"><span>${screen.slideNumber}/${screen.slideCount}</span>${segments(screen.slideCount, screen.slideNumber, { width: 824, height: 24, gap: 8 }, "#EEFF33")}</div>`
  : "");
