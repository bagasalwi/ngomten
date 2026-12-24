/**
 * A photo design as a Reel (docs/template-foto-video.md): one page of a photo template, at the
 * template's own size, with the content's video playing where its main photo goes. The config
 * carries its own copy of the page (photoTemplateId, photoSlideType, photoContent, photoStyle),
 * taken from a photo design of the content ("Jadikan video").
 *
 * How it is drawn: the page is captured twice, with a black and with a white stand-in photo of the
 * video's shape. Where the two captures differ is the photo (photoReelMatte): the page becomes one
 * still overlay with the photo cut out, keeping the shading, tints and soft edges the design lays
 * over its photo. The video plays under that overlay, placed and cropped like the photo was
 * (photoReelPlacement), in every element that showed the photo.
 */
import { pageContext, type ImageDesign, type ImageSlideInput } from "./image-slide";
import { imageDesignForTemplate } from "./editorial-designs";
import { validReelsBrandUrl } from "./reels-card";
import type { WorkspaceBrand } from "./brand";
import { LAYERS_REEL_TEMPLATE_ID, LAYERS_TEMPLATE_ID } from "./layers";
import type { TemplateDefinition } from "./index";

export const PHOTO_REEL_TEMPLATE_ID = "tmpl_photo_reel";
export const PHOTO_REEL_STYLE = "photo-reel";
export const isPhotoReel = (value: unknown): boolean => value === PHOTO_REEL_STYLE || value === PHOTO_REEL_TEMPLATE_ID;
/** The bank row (type video, hidden from the template lists): the photo design travels in each output's config. */
export const PHOTO_REEL_TEMPLATE: TemplateDefinition = {
  id: PHOTO_REEL_TEMPLATE_ID,
  slug: PHOTO_REEL_STYLE,
  name: "Template foto (Reels)",
  type: "video",
  renderer: "html",
  dimensions: { width: 1080, height: 1350 },
};

/** Bank rows that only render (their designs come from elsewhere): kept out of every template list. */
export const RENDER_ONLY_TEMPLATE_IDS: readonly string[] = [LAYERS_TEMPLATE_ID, LAYERS_REEL_TEMPLATE_ID, PHOTO_REEL_TEMPLATE_ID];

/** The config keys of the page copy: an editor sends them back on every save, or they are lost. */
export const PHOTO_REEL_KEYS = ["photoTemplateId", "photoTemplateName", "photoSlideType", "photoContent", "photoStyle", "photoOutputId", "width", "height", "aspectRatio", "mediaDuration"] as const;

/** Ranking List (a still per row, no main photo) and builder designs (they have their own reels). */
const NO_MAIN_PHOTO: ReadonlySet<string> = new Set(["ranking-list", "layers"]);

/** The photo design a template id draws, when it has a main photo the video can take; else null. */
export function photoReelDesign(templateId: unknown): ImageDesign | null {
  if (typeof templateId !== "string") return null;
  const design = imageDesignForTemplate(templateId);
  return design && !NO_MAIN_PHOTO.has(design) ? design : null;
}

/** Designs whose layouts can show the brand's second logo (as the photo renderer passes it). */
const SECOND_LOGO_DESIGNS: ReadonlySet<string> = new Set(["single-image", "quote-card", "tweet-card", "ranking-list", "classic"]);
export const designShowsSecondLogo = (design: string | null | undefined): boolean => SECOND_LOGO_DESIGNS.has(design || "");

const record = (value: unknown): Record<string, any> => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {});
const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);

/** The reel's frame: the photo template's own size (`dimensions` from the registry), in even pixels. */
export function photoReelCanvas(dimensions?: { width?: number; height?: number } | null): { width: number; height: number } {
  return { width: even(Number(dimensions?.width) || 1080), height: even(Number(dimensions?.height) || 1350) };
}

const ratioOf = (canvas: { width: number; height: number }) => {
  const known: Array<[string, number]> = [["9:16", 9 / 16], ["4:5", 4 / 5], ["3:4", 3 / 4], ["1:1", 1]];
  return known.find(([, value]) => Math.abs(canvas.width / canvas.height - value) < 0.01)?.[0] ?? `${canvas.width}:${canvas.height}`;
};

/** The config as the renderer draws it: the frame is always the template's, whatever was stored. */
export function resolvePhotoReel(config: Record<string, any>, dimensions?: { width?: number; height?: number } | null): Record<string, any> {
  const canvas = photoReelCanvas(dimensions);
  return { ...config, layoutStyle: PHOTO_REEL_STYLE, width: canvas.width, height: canvas.height, aspectRatio: ratioOf(canvas) };
}

/** A page copy larger than this is refused (a page holds texts and a few image ids). */
const MAX_PAGE_COPY = 64 * 1024;

/** Why this config cannot be drawn as a photo reel, in Indonesian, or null. */
export function validatePhotoReel(config: Record<string, any> | null | undefined): string | null {
  const c = record(config);
  if (!photoReelDesign(c.photoTemplateId)) return "Pilih template foto untuk video ini.";
  if (c.photoSlideType !== undefined && (typeof c.photoSlideType !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(c.photoSlideType))) return "Halaman desain foto tidak valid.";
  for (const key of ["photoContent", "photoStyle"]) {
    const value = c[key];
    if (value === undefined) continue;
    if (!value || typeof value !== "object" || Array.isArray(value)) return "Isi desain foto tidak valid.";
    if (JSON.stringify(value).length > MAX_PAGE_COPY) return "Isi desain foto terlalu besar.";
  }
  if (c.photoTemplateName !== undefined && (typeof c.photoTemplateName !== "string" || c.photoTemplateName.length > 160)) return "Nama desain foto tidak valid.";
  if (c.photoOutputId !== undefined && c.photoOutputId !== null && (typeof c.photoOutputId !== "string" || c.photoOutputId.length > 64)) return "Desain foto asal tidak valid.";
  return null;
}

/** The page copy a photo design's first page gives a reel ("Jadikan video"). */
export function photoReelConfigFromPage(page: {
  templateId: string; templateName?: string | null; outputId?: string | null;
  slideType?: string | null; content?: unknown; style?: unknown;
}): Record<string, any> {
  return {
    layoutStyle: PHOTO_REEL_STYLE,
    photoTemplateId: page.templateId,
    ...(page.templateName ? { photoTemplateName: String(page.templateName).slice(0, 160) } : {}),
    ...(page.outputId ? { photoOutputId: page.outputId } : {}),
    photoSlideType: typeof page.slideType === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(page.slideType) ? page.slideType : "cover",
    photoContent: record(page.content),
    photoStyle: record(page.style),
  };
}

/** The storage key of the page's own uploaded footer, when it uses one; else null. */
export function photoReelCustomFooter(style: Record<string, any>): string | null {
  if (style.footerType !== "custom" || !style.customFooterUrl || !validReelsBrandUrl(style.customFooterUrl)) return null;
  return String(style.customFooterUrl).replace(/^\/api\/storage\//, "");
}

/**
 * The page's slide input, as the photo renderer builds it for a one-page design: `primary` is the
 * main photo (the renderer's stand-in, a preview's video frame); `image` resolves the page's other
 * pictures (an unknown or stale one is left out, never an error); the logos and footer are the
 * workspace brand's, already resolved.
 */
export function photoReelSlideInput(config: Record<string, any>, o: {
  primary?: string;
  image: (reference: unknown) => string | undefined;
  logoUrl?: string; logoAltUrl?: string; footerUrl?: string; customFooterUrl?: string;
  brand?: WorkspaceBrand; fontOrigin?: string;
}): ImageSlideInput {
  const design = photoReelDesign(config.photoTemplateId);
  if (!design) throw new Error("Pilih template foto untuk video ini.");
  const slideType = typeof config.photoSlideType === "string" ? config.photoSlideType : "cover";
  const style = record(config.photoStyle);
  const { content, ...place } = pageContext(design, [{ templateSlideType: slideType, content: record(config.photoContent), styleOverrides: {} }], 0, style);
  return {
    design, slideType, content,
    images: { primary: o.primary, secondary: o.image(content.secondaryImage), tertiary: o.image(content.tertiaryImage), quaternary: o.image(content.quaternaryImage) },
    logoUrl: o.logoUrl || "", logoAltUrl: designShowsSecondLogo(design) ? o.logoAltUrl || "" : "", footerUrl: o.footerUrl || "", customFooterUrl: o.customFooterUrl,
    brand: o.brand, style, fontOrigin: o.fontOrigin, slideNumber: 1, slideCount: 1, ...place,
  };
}

/**
 * The page as one overlay over the video, from two captures (rgb24, `pixels` each) that differ only
 * in the main photo: black, then white. Where they agree the page covers the video. Where they
 * differ by d, the photo shows through by d/255 (opacity, dark gradients and soft edges over the
 * photo are linear, so they come out exact), and the page's own colour there is what the black
 * capture holds without the photo: black × through + colour × alpha = black capture.
 * Returns rgba, and how many pixels show the photo by more than a trace.
 */
export function photoReelMatte(black: Uint8Array, white: Uint8Array, pixels: number): { rgba: Uint8Array; photo: number } {
  if (black.length < pixels * 3 || white.length < pixels * 3) throw new Error("Tangkapan desain foto tidak lengkap.");
  const rgba = new Uint8Array(pixels * 4);
  let photo = 0;
  for (let i = 0; i < pixels; i++) {
    const j = i * 3, k = i * 4;
    const r = black[j], g = black[j + 1], b = black[j + 2];
    const through = Math.max(white[j] - r, white[j + 1] - g, white[j + 2] - b, 0);
    if (through > 8) photo++;
    const alpha = 255 - through;
    if (alpha <= 0) continue;
    rgba[k] = Math.min(255, Math.round((r * 255) / alpha));
    rgba[k + 1] = Math.min(255, Math.round((g * 255) / alpha));
    rgba[k + 2] = Math.min(255, Math.round((b * 255) / alpha));
    rgba[k + 3] = alpha;
  }
  return { rgba, photo };
}

/** An element of the page that shows the main photo, as the capture reads it (CSS pixels). */
export interface PhotoReelSpotCss {
  kind: "img" | "bg";
  x: number; y: number; w: number; h: number;
  /** object-fit (img) or background-size (bg). */
  fit: string;
  /** object-position (img) or background-position (bg), as computed ("30% 40%", "12px 0px"). */
  position: string;
  /** The computed filter ("none", "blur(24px) grayscale(1)"). */
  filter: string;
}

/**
 * Where the video goes for one spot: scaled to scaleW × scaleH, cropped to cropW × cropH from
 * (cropX, cropY), laid at (x, y) on the frame; blurred and greyed when the photo was (the matte
 * already holds the linear filters, brightness, contrast and opacity, so they are not repeated).
 */
export interface PhotoReelPlacement {
  scaleW: number; scaleH: number;
  cropX: number; cropY: number; cropW: number; cropH: number;
  x: number; y: number;
  blur: number; gray: number;
}

type Fit = "cover" | "contain" | "fill";
function fitOf(spot: PhotoReelSpotCss): Fit {
  const value = spot.fit.split(",")[0].trim();
  if (value === "contain" || value === "scale-down") return "contain";
  if (value === "fill" || (spot.kind === "bg" && value === "100% 100%")) return "fill";
  return "cover";
}

/** One position token as the offset of the scaled media in its box: N% of the room left, or N px. */
function offsetOf(token: string | undefined, room: number): number {
  const value = (token || "50%").trim();
  const number = Number.parseFloat(value);
  if (!Number.isFinite(number)) return room / 2;
  return value.endsWith("%") ? (room * number) / 100 : number;
}

function filterAmount(filter: string, name: string): number {
  const match = new RegExp(`${name}\\(([-\\d.]+)(px|%)?\\)`).exec(filter || "");
  if (!match) return 0;
  const value = Number(match[1]);
  return Number.isFinite(value) ? (match[2] === "%" ? value / 100 : value) : 0;
}

/**
 * The video's place for one spot, the way the browser drew the stand-in photo there: object-fit or
 * background-size and the position (the photo's crop) in its box, clipped to the box and the frame.
 * Null when nothing of it is visible.
 */
export function photoReelPlacement(spot: PhotoReelSpotCss, media: { width: number; height: number }, frame: { width: number; height: number }): PhotoReelPlacement | null {
  const mw = Math.max(1, media.width), mh = Math.max(1, media.height);
  if (!(spot.w >= 1 && spot.h >= 1)) return null;
  const fit = fitOf(spot);
  const s = fit === "contain" ? Math.min(spot.w / mw, spot.h / mh) : Math.max(spot.w / mw, spot.h / mh);
  const scaleW = Math.max(2, Math.round(fit === "fill" ? spot.w : mw * s));
  const scaleH = Math.max(2, Math.round(fit === "fill" ? spot.h : mh * s));
  const [px, py] = spot.position.split(",")[0].trim().split(/\s+/);
  const left = spot.x + offsetOf(px, spot.w - scaleW);
  const top = spot.y + offsetOf(py, spot.h - scaleH);
  // What shows: the scaled media, inside its box, inside the frame.
  const x0 = Math.round(Math.max(left, spot.x, 0)), x1 = Math.round(Math.min(left + scaleW, spot.x + spot.w, frame.width));
  const y0 = Math.round(Math.max(top, spot.y, 0)), y1 = Math.round(Math.min(top + scaleH, spot.y + spot.h, frame.height));
  if (x1 - x0 < 1 || y1 - y0 < 1) return null;
  const cropX = Math.min(scaleW - 1, Math.max(0, x0 - Math.round(left)));
  const cropY = Math.min(scaleH - 1, Math.max(0, y0 - Math.round(top)));
  return {
    scaleW, scaleH, cropX, cropY,
    cropW: Math.min(x1 - x0, scaleW - cropX), cropH: Math.min(y1 - y0, scaleH - cropY),
    x: x0, y: y0,
    blur: Math.max(0, Math.min(200, filterAmount(spot.filter, "blur"))),
    gray: Math.max(0, Math.min(1, filterAmount(spot.filter, "grayscale"))),
  };
}

const num = (value: number) => String(Math.round(value * 1000) / 1000);

/**
 * The encode's graph: input 0 the video, 1 the page with a black photo (the ground, seen only
 * where the photo shows and no spot covers), 2 the overlay. The video goes into every spot in the
 * page's order (a blurred backdrop before the photo over it), then the overlay on top.
 */
export function photoReelFilter(placements: readonly PhotoReelPlacement[]): string {
  if (!placements.length) throw new Error("Desain foto ini tidak punya tempat foto untuk video.");
  const n = placements.length;
  const sources = n > 1 ? placements.map((_, i) => `[s${i}]`) : ["[0:v]"];
  const parts: string[] = n > 1 ? [`[0:v]split=${n}${sources.join("")}`] : [];
  placements.forEach((p, i) => {
    const look = [`scale=${p.scaleW}:${p.scaleH}:flags=bicubic`, "setsar=1", "format=rgba", `crop=${p.cropW}:${p.cropH}:${p.cropX}:${p.cropY}`];
    if (p.gray > 0) look.push(`hue=s=${num(1 - p.gray)}`, "format=rgba");
    // A blur is drawn at a quarter of the size (as the blurred backdrops of the other reels): the same
    // look for a fraction of the work.
    if (p.blur >= 4 && p.cropW >= 16 && p.cropH >= 16) look.push(`scale=${even(p.cropW / 4)}:${even(p.cropH / 4)}`, `gblur=sigma=${num(p.blur / 4)}`, `scale=${p.cropW}:${p.cropH}`, "format=rgba");
    else if (p.blur > 0) look.push(`gblur=sigma=${num(p.blur)}`, "format=rgba");
    parts.push(`${sources[i]}${look.join(",")}[v${i}]`);
  });
  parts.push("[1:v]format=rgba[m0]");
  placements.forEach((p, i) => parts.push(`[m${i}][v${i}]overlay=${p.x}:${p.y}:format=auto[m${i + 1}]`));
  parts.push(`[m${n}][2:v]overlay=0:0:format=auto,format=yuv420p[out]`);
  return parts.join(";");
}

/** The stand-in photo's size: the video's shape, at most 1920 px on its long side. */
export function photoReelStandInSize(media: { width?: number | null; height?: number | null } | null | undefined): { width: number; height: number } {
  const width = Number(media?.width) > 0 ? Number(media!.width) : 1920;
  const height = Number(media?.height) > 0 ? Number(media!.height) : 1080;
  const scale = Math.min(1, 1920 / Math.max(width, height));
  return { width: even(width * scale), height: even(height * scale) };
}
