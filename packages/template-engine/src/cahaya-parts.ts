import { escapeEditorialText as esc } from "./editorial-designs";
import { imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";
import type { WorkspaceBrand } from "./brand";
import type { CahayaPanorama, CahayaStyle, CahayaTheme, FamilyRow } from "./cahaya-templates";
import { LINE_RISE, hexRgb, lightBeam, t, tiltedLine, u } from "./light-effects";

/**
 * The pieces every Cahaya layout is built from: the photo and its boxes, the washes, the glass
 * panel and card (whose blur is the page's own photo), the paper under a light page's line and the
 * text boxes. Sizes are px of a 1080-wide page.
 */
export const INK = "12,13,13";
export const PAPER = "255,255,250";
export const k = (alpha: number) => `rgba(${INK},${alpha})`;
export const w = (alpha: number) => `rgba(${PAPER},${alpha})`;
export const THEMES = {
  gelap: { surface: "#0C0D0D", ink: "#FFFFFA", grain: 0.5 },
  terang: { surface: "#FFFFFA", ink: "#141414", grain: 0.42 },
} as const;
export const crop = (value?: number) => (Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50);

export const wash = (background: string, box = "top:0;height:100%") => `<div class="lapis" aria-hidden="true" style="${box};background:${background}"></div>`;
/** The dark top that keeps the logo and the strip readable on a photo. */
export const topShade = (theme: CahayaTheme) => (theme === "gelap" ? `rgba(${INK},.68) 0%,rgba(${INK},.4) 11%,rgba(${INK},0) 24%` : `rgba(${INK},.62) 0%,rgba(${INK},.36) 11%,rgba(${INK},0) 24%`);
/** The same for a light page whose photo stays bright at the top: white, under dark letters. */
export const PAPER_SHADE = `linear-gradient(180deg,${w(0.86)} 0%,${w(0.62)} 11%,${w(0)} 25%)`;

/** One of the page's pictures: its URL, its focus point and the editor slot it fills. */
export interface CahayaPhoto { url: string; x?: number; y?: number; slot: "image" | "secondaryImage"; label: string }

/** What a layout draws with. */
export interface CahayaPage {
  s: CahayaStyle;
  dark: boolean;
  bar: string;
  photos: { main: CahayaPhoto; second: CahayaPhoto };
  slots: SlideSlots;
  /** The title as markup (bold words are <strong>), and whether it has words. */
  headline: string;
  summary: string;
  badge: string;
  source: string;
  extra: string;
  number: string;
  rows: (max: number) => FamilyRow[];
  itemNumber: number;
  itemCount: number;
  panorama: CahayaPanorama;
  /** The mascot's picture for a pose (the page may choose another), "" without one. */
  mascot: (pose: string) => string;
  mascotName: string;
  brand?: WorkspaceBrand;
  beam: (top: number, opacity?: number) => string;
}

/** What a layout gives back; the renderer adds the grain, the logo and the strip. */
export interface CahayaDrawing {
  /** Under the grain, back to front. */
  layers: string;
  /** Over the grain: the shade behind the logo and the strip. */
  shade?: string;
  copy: string;
  css?: string;
  /** A light page's strip on a dark photo top is white. */
  onPhoto?: boolean;
  /** Reels covers: no strip, the logo in the middle, 1920 px high. */
  reels?: boolean;
}

const rect = (box: { left?: number; top: number; width?: number; height: number }) =>
  `${box.left !== undefined ? `left:${u(box.left)};` : ""}top:${u(box.top)};${box.width !== undefined ? `width:${u(box.width)};` : ""}height:${u(box.height)}`;
const focus = (photo: CahayaPhoto) => `object-position:${crop(photo.x)}% ${crop(photo.y)}%`;

/** The sharp photo: a clickable slot in the editor, a grey field while it is empty. */
export function photoBox(page: CahayaPage, box: { left?: number; top: number; width?: number; height: number; filter?: string; clip?: string; placeholder?: string; placeholderSize?: "lg" | "md" }, photo = page.photos.main, inner?: string): string {
  const image = photo.url ? inner ?? `<img src="${esc(photo.url)}" alt="" style="${focus(photo)}${box.filter ? `;filter:${box.filter}` : ""}">` : "";
  const hint = page.slots.on && !photo.url ? imageSlotPlaceholder(true, box.placeholder || `left:0;right:0;top:0;height:${u(Math.min(box.height, 900))}`, box.placeholderSize || "lg") : "";
  return `<div class="photo${photo.url ? "" : " empty"}"${slideSlotAttrs(page.slots, photo.slot, photo.label, !photo.url)} style="${rect(box)}${box.clip ? `;clip-path:${box.clip}` : ""}">${image || hint}</div>`;
}

/** The photo again, blurred: it fills the 90 px larger box behind a pane of glass, or sits where `box` says. */
export function blurredPhoto(photo: CahayaPhoto, box?: { left: number; top: number; width?: number; height: number; mirror?: "left" | "right" }): string {
  if (!photo.url) return "";
  const place = box ? `;inset:auto;left:${u(box.left)};top:${u(box.top)};width:${box.width === undefined ? "100%" : u(box.width)};height:${u(box.height)}${box.mirror ? `;-webkit-box-reflect:${box.mirror}` : ""}` : "";
  return `<img src="${esc(photo.url)}" alt="" style="${focus(photo)}${place}">`;
}
export const mascotImage = (src: string, box: { left: number; top: number; size: number }) =>
  src ? `<img class="tokoh" src="${esc(src)}" alt="" style="left:${u(box.left)};top:${u(box.top)};width:${u(box.size)};height:${u(box.size)}">` : "";
/** The blurred layer itself. `base` is what shows where no picture is (glass over a plain page). */
export const blurLayer = (inner: string, filter: { blur: number; brightness: number; saturate: number }, height = 1440, base = "") =>
  `<div class="kaca__foto" style="${height !== 1440 ? `height:${u(height + 180)};` : ""}${base ? `background:${base};` : ""}filter:blur(${u(filter.blur)}) brightness(${filter.brightness}) saturate(${filter.saturate})">${inner}</div>`;

/** The panel's sheen: a dark page sinks towards the bottom, a light one turns to milk glass. */
export function panelFilm(page: CahayaPage, top: number, height = 1440, milk: readonly [number, number, number] = [0.46, 0.74, 0.88]): string {
  const area = `top:${u(top)};height:${u(height - top)}`;
  return page.dark
    ? wash(`linear-gradient(180deg,${k(0)} 0%,${k(0.5)} 62%,${k(0.72)} 100%)`, area) + wash(`linear-gradient(174.6deg,${w(0.17)} 0,${w(0.04)} ${u(170)},${w(0)} ${u(280)})`, `top:${u(top)};height:${u(340)}`)
    : wash(`linear-gradient(174.6deg,${w(milk[0])} ${u(70)},${w(milk[1])} ${u(330)},${w(milk[2])} ${u(640)})`, area);
}
/** Glass from the tilted line at `top` down to the end of the page. */
export const glassPanel = (top: number, inner: string) =>
  `<div class="kaca" aria-hidden="true" style="clip-path:polygon(0 ${u(top + LINE_RISE)},100% ${u(top)},100% 100%,0 100%)">${inner}</div>`;
/** The line on the glass's edge. */
export const glassEdge = (page: CahayaPage, top: number) => (page.dark
  ? tiltedLine({ top, width: 3, background: `linear-gradient(90deg,${w(0.35)} 0%,${page.bar} 60%,${w(0.92)} 82%,${page.bar} 100%)` })
  : tiltedLine({ top, width: 4, background: `linear-gradient(90deg,#FFFFFA 0%,${page.bar} 45%,#FFFFFA 78%,${page.bar} 100%)` }));
/** A light page's own line: its colour at both ends, white in the middle. */
export const paperEdge = (page: CahayaPage, top: number) => tiltedLine({ top, width: 4, background: `linear-gradient(90deg,${page.bar} 0%,#FFFFFA 50%,${page.bar} 100%)` });
/** A light page turns to paper under the line at `top`. */
export const paper = (top: number, height = 1440) =>
  wash(`linear-gradient(174.6deg,${w(0.9)} ${u(100)},#FFFFFA ${u(220)})`, `top:${u(top)};height:${u(height - top)};clip-path:polygon(0 ${u(LINE_RISE)},100% 0,100% 100%,0 100%)`);

/** The glass card: a pane with its own edges, standing free of the page's sides. Its top right corner is at `top`. */
export function glassCard(page: CahayaPage, top: number, inner: string, filter: { blur?: number; brightness: number; saturate?: number }, milk: readonly [number, number, number] = [0.6, 0.82, 0.92]): string {
  const area = `top:${u(top)};height:${u(1392 - top)}`;
  const halo = page.dark
    ? `<div class="bayang" aria-hidden="true" style="left:${u(48)};top:${u(top + 26)};width:${u(984)};height:${u(1392 - top)};background:${k(0.55)};filter:blur(${u(44)})"></div>`
    : `<div class="bayang" aria-hidden="true" style="left:${u(48)};top:${u(top + 40)};width:${u(984)};height:${u(1372 - top)};background:rgba(20,20,20,.42);filter:blur(${u(38)})"></div>`;
  const film = page.dark
    ? wash(`linear-gradient(174.6deg,${w(0.18)} 0,${w(0.05)} ${u(170)},${w(0)} ${u(300)})`, area) + wash(`linear-gradient(180deg,${k(0)} 0%,${k(0.42)} 70%,${k(0.55)} 100%)`, area)
    : wash(`linear-gradient(174.6deg,${w(milk[0])} ${u(70)},${w(milk[1])} ${u(330)},${w(milk[2])} ${u(640)})`, area);
  const side = page.dark ? `linear-gradient(180deg,${w(0.5)},${w(0.12)} 60%,${w(0.2)})` : `linear-gradient(180deg,#FFFFFA,${w(0.6)})`;
  const edge = page.dark
    ? { width: 3, background: `linear-gradient(90deg,${w(0.35)} 0%,${page.bar} 60%,${w(0.92)} 82%,${page.bar} 100%)` }
    : { width: 4, background: `linear-gradient(90deg,#FFFFFA 0%,${page.bar} 45%,#FFFFFA 78%,${page.bar} 100%)` };
  const line = (style: string) => `<i class="tepi" aria-hidden="true" style="${style}"></i>`;
  return halo
    + `<div class="kaca" aria-hidden="true" style="clip-path:polygon(${u(48)} ${u(top + 93)},${u(1032)} ${u(top)},${u(1032)} ${u(1392)},${u(48)} ${u(1392)})">`
    + blurLayer(inner, { blur: filter.blur ?? 40, brightness: filter.brightness, saturate: filter.saturate ?? (page.dark ? 1.2 : 1.6) }, 1440, "") + film
    + page.beam(top - 313, page.dark ? 0.8 : 0.9)
    + line(`left:${u(48)};top:${u(top + 93)};width:${u(2)};height:${u(1299 - top)};background:${side}`)
    + line(`left:${u(1030)};top:${u(top)};width:${u(2)};height:${u(1392 - top)};background:${side}`)
    + line(`left:${u(48)};top:${u(1390)};width:${u(984)};height:${u(2)};background:${w(page.dark ? 0.2 : 0.6)}`)
    + `</div>`
    + line(`left:${u(48)};top:${u(top)};width:${u(984)};height:${u(93 + edge.width)};background:${edge.background};clip-path:polygon(0 ${u(93)},100% 0,100% ${u(edge.width)},0 ${u(93 + edge.width)})`);
}

/** Down to 14% for one line that may not break ("Pertengahan September" in the room of "8 April"). */
const LONG_STEPS = Array.from({ length: 44 }, (_, i) => +(1 - i * 0.02).toFixed(2)).join(",");
/** A text box: its texts shrink together until they fit it, and it ends above the bottom line. */
export function textBox(place: { left: number; right?: number; width?: number; top?: number; height?: number; bottom?: number }, inner: string, options: { cls?: string; free?: boolean; long?: boolean } = {}): string {
  const css = (["left", "right", "width", "top", "height", "bottom"] as const).filter((key) => place[key] !== undefined).map((key) => `${key}:${u(place[key]!)}`).join(";");
  return `<div class="kotak${options.cls ? ` ${options.cls}` : ""}" data-fit${options.long ? ` data-steps="${LONG_STEPS}"` : ""}${options.free ? "" : ` data-above${options.cls?.includes("kotak--bawah") ? `="bawah"` : ""}`} style="${css}"><div>${inner}</div></div>`;
}
export const title = (page: CahayaPage, look: "cahaya" | "kaca-judul", size: number, extra = "") => `<h1 class="hl headline ${look}" style="font-size:${t(size)}${extra ? `;${extra}` : ""}">${page.headline}</h1>`;
/** The line at the bottom: a key text on the left, the credit on the right. */
export const footLine = (left: string, right: string, box: { left?: number; right?: number; bottom?: number } = {}) => (left || right
  ? `<div class="kaki" style="left:${u(box.left ?? 80)}${box.right !== undefined ? `;right:${u(box.right)}` : ""}${box.bottom !== undefined ? `;bottom:${u(box.bottom)}` : ""}">${left || "<span></span>"}${right}</div>`
  : "");
export const creditText = (text: string) => (text ? `<span class="kredit src source">${esc(text)}</span>` : "");
/** The key line: yellow letters on dark pages, a yellow block on light ones; `plain` keeps the page's ink. */
export const keyLine = (page: CahayaPage, text: string, size: number, options: { plain?: boolean; cls?: string } = {}) => (text
  ? `<span class="info${page.dark || options.plain ? "" : " info--stabilo"}${options.cls ?? " sm summary"}" style="font-size:${u(size)}${page.dark && !options.plain ? ";color:#EEFF33" : ""}">${esc(text)}</span>`
  : "");
export const lightFor = (colours: { glow: string; bar: string; line?: string }, theme: CahayaTheme) => (top: number, opacity = 1) =>
  lightBeam({ top, theme, glow: hexRgb(colours.glow), line: hexRgb(colours.line ?? colours.bar), opacity });
