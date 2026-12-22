import { categoryLabels } from "./category-badges";
import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { DISPLAY_FONT_OPTIONS, editorialFontCss, EDITORIAL_FONT_OPTIONS, withOptionalFonts } from "./editorial-style";
import { fontStackIn, isCustomFontId } from "./custom-fonts";
import { EMPTY_BRAND, brandLogos, brandSocialFooterHtml, type WorkspaceBrand } from "./brand";
import { imageSlotHead, imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";
import type { TemplateDefinition } from "./index";
import { DEFAULT_LAYER_ICON, LAYER_ICON_IDS, layerIconSvg } from "./layer-icons";
import { designImageUrl, isDesignImageKey } from "./design-images";
import { shownBetween } from "./media-pieces";
export * from "./layer-icons";
export * from "./design-images";

/**
 * Layer templates: designs people draw in the template builder (/templates/builder) instead of
 * code. A document is a list of absolutely placed layers on a 1080 px wide canvas; texts and
 * photos can be bound to the content (title, category, source, the slide's images), so one design
 * serves every content. The same HTML feeds the builder canvas, the editor preview, the browser
 * export and the server render.
 */
export const LAYERS_TEMPLATE_ID = "tmpl_layers";
export const LAYERS_TEMPLATE_SLUG = "layers";

/**
 * The one bank row every builder design renders through: an output keeps `templateId:
 * "tmpl_layers"` and carries its own copy of the design in `config.layerDoc` (and the source in
 * `config.layerTemplateId`), so a later edit of the master never changes finished content.
 */
export const LAYERS_TEMPLATE: TemplateDefinition = {
  id: LAYERS_TEMPLATE_ID,
  slug: LAYERS_TEMPLATE_SLUG,
  name: "Template buatan",
  type: "carousel",
  renderer: "html",
  dimensions: { width: 1080, height: 1350 },
  slideTypes: {
    cover: {
      type: "cover",
      name: "Halaman",
      description: "Desain dari template builder.",
      defaultContent: { badge: "", title: "", subtitle: "", source: "", image: "", cropX: 50, cropY: 50 },
      fields: [
        { key: "title", label: "Judul", type: "text", required: true },
        { key: "subtitle", label: "Ringkasan", type: "text" },
      ],
    },
  },
};
export const LAYER_FORMATS = {
  "4:5": { width: 1080, height: 1350, label: "Feed 4:5" },
  "1:1": { width: 1080, height: 1080, label: "Persegi 1:1" },
  "9:16": { width: 1080, height: 1920, label: "Story 9:16" },
} as const;
export type LayerFormat = keyof typeof LAYER_FORMATS;
export const LAYER_TYPES = ["rect", "ellipse", "line", "text", "image", "badge", "logo", "footer", "video", "glass", "backdrop", "icon", "picture"] as const;
export type LayerType = (typeof LAYER_TYPES)[number];
/** What a text layer shows: its own text, or a field of the content. */
export const TEXT_BINDINGS = {
  "": "Teks bebas", title: "Judul konten", subtitle: "Ringkasan", source: "Sumber / hak cipta", handle: "Akun sosial",
  // Texts of the design's own that each content fills in (a list's rows, a date, a label). The
  // layer's name is the field's label in the editors and its text is the sample shown until then.
  extra1: "Teks tambahan 1", extra2: "Teks tambahan 2", extra3: "Teks tambahan 3", extra4: "Teks tambahan 4", extra5: "Teks tambahan 5", extra6: "Teks tambahan 6",
  extra7: "Teks tambahan 7", extra8: "Teks tambahan 8",
} as const;
export type TextBinding = keyof typeof TEXT_BINDINGS;
/** The slide image a photo layer shows. */
export const MEDIA_BINDINGS = { image: "Gambar utama", secondaryImage: "Gambar kedua", tertiaryImage: "Gambar ketiga" } as const;
/** The content key of each picture's focus point (percent). */
const MEDIA_CROP: Record<keyof typeof MEDIA_BINDINGS, [string, string]> = { image: ["cropX", "cropY"], secondaryImage: ["secondaryCropX", "secondaryCropY"], tertiaryImage: ["tertiaryCropX", "tertiaryCropY"] };
export const isExtraBinding = (bind: string): boolean => /^extra[1-8]$/.test(bind);
export type MediaBinding = keyof typeof MEDIA_BINDINGS;
/** The builder's fonts: the editorial ones and the display faces. */
export const LAYER_FONT_OPTIONS: ReadonlyArray<{ id: string; label: string; value: string }> = [...EDITORIAL_FONT_OPTIONS, ...DISPLAY_FONT_OPTIONS];
export const LAYER_FONT_IDS = LAYER_FONT_OPTIONS.map((font) => font.id);
/**
 * How a box is cut: plain geometry (triangle, diamond, hexagon, star, arrow), a comic burst, a torn
 * paper strip, a speech bubble with its tail, a chat bubble. The cuts in `LAYER_CUTS` also frame a
 * photo (Bingkai foto); the bubbles are for boxes only.
 */
export const LAYER_SHAPES = {
  "": "Kotak biasa", triangle: "Segitiga", diamond: "Belah ketupat", hexagon: "Segi enam", star: "Bintang", arrow: "Panah",
  burst: "Ledakan", torn: "Sobekan kertas", bubble: "Balon kata", "chat-in": "Balon pesan masuk", "chat-out": "Balon pesan keluar",
} as const;
export type LayerShape = keyof typeof LAYER_SHAPES;
/** How a fill runs from its first colour to its second: not at all, along a line, or from the middle out. */
export const LAYER_GRADIENTS = { "": "Satu warna", linear: "Gradasi lurus", radial: "Gradasi melingkar" } as const;
export type LayerGradient = keyof typeof LAYER_GRADIENTS;
/** A drawn surface over the fill (a text takes "chroma" only). */
export const LAYER_PATTERNS = {
  "": "Polos", halftone: "Titik komik", scanlines: "Garis layar", vignette: "Tepi gelap", tracking: "Gangguan pita", foil: "Foil pelangi", paper: "Serat kertas", bands: "Pita tiga warna", chroma: "Tepi warna (teks)",
} as const;
export type LayerPattern = keyof typeof LAYER_PATTERNS;
export type Align = "left" | "center" | "right";

export interface Layer {
  id: string;
  type: LayerType;
  name: string;
  x: number; y: number; w: number; h: number;
  rot: number; opacity: number; hidden: boolean; locked: boolean;
  fill: string; radius: number; stroke: string; strokeW: number; shadow: number;
  /**
   * Gradasi (boxes, circles, a text's background): the fill runs from `fill` to `fill2`
   * ("transparent" fades it out, the scrim over a photo), along `gradAngle` degrees when linear.
   */
  grad: LayerGradient; fill2: string; gradAngle: number;
  /** An icon layer's glyph (`LAYER_ICONS`): lines in `color`, the inside in `fill`, line weight from `weight` (400 = 2 px on the 24 px grid). */
  icon: string;
  /**
   * Gambar tetap (type "picture"): the storage key of a picture of the design's own
   * (design-images.ts), the same in every content. It takes `fit`, `fx`/`fy`, `radius`, `shape`
   * (Bingkai) and `shadow`.
   */
  src: string;
  // text and badge
  text: string; bind: TextBinding; font: string; size: number; weight: number; color: string; emph: string;
  align: Align; valign: "top" | "center" | "bottom"; lh: number; ls: number; upper: boolean; autoFit: boolean; pad: number;
  gap: number; padX: number;
  // image
  media: MediaBinding; fit: "cover" | "contain"; fx: number; fy: number;
  // logo
  variant: "dual" | "mokultur" | "ngobrolin";
  // glass (blur of what is behind it, strength of its tint) and backdrop (blur, darkening)
  blur: number; tint: number; dim: number;
  // creative: the box's cut and drawn surface, a solid offset shadow (px), the marker behind emphasised words
  shape: LayerShape; pattern: LayerPattern; hard: number; mark: string;
  /** The part of the design this layer belongs to ("Kartu", "Logo"): layers of one part move and scale together in the editors. */
  group: string;
}
/** A carousel page design after the first; the first page is the document's own background and layers. */
export interface LayerPage {
  id: string;
  name: string;
  background: string;
  layers: Layer[];
}
export interface LayerDoc {
  version: 1;
  format: LayerFormat;
  /** The first page (cover), and the only one of a single image. */
  background: string;
  layers: Layer[];
  /** More page designs for carousels; each slide picks one by `content.layerPage` (empty = the first). */
  pages?: LayerPage[];
  /** Name of the first page in the builder. */
  name?: string;
}
export const MAX_LAYER_PAGES = 10;
/** Every page design, the first (id "") included. */
export function layerDocPages(doc: LayerDoc): LayerPage[] {
  return [{ id: "", name: doc.name || "Halaman utama", background: doc.background, layers: doc.layers }, ...(doc.pages || [])];
}
/** The page a slide shows: its `layerPage`, else the first. */
export function layerDocPage(doc: LayerDoc, pageId?: unknown): LayerPage {
  const pages = layerDocPages(doc);
  return (typeof pageId === "string" && pageId ? pages.find((page) => page.id === pageId) : undefined) || pages[0];
}

export const MAX_LAYERS = 60;
const COLOR = /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i;

export const LAYER_DEFAULTS: Record<LayerType, Partial<Layer>> = {
  rect: { w: 420, h: 300, fill: "#F1FF32", radius: 24 },
  ellipse: { w: 320, h: 320, fill: "#FFFFFF" },
  line: { w: 600, h: 6, fill: "#000000", radius: 3 },
  text: { w: 860, h: 240, text: "Tulis teks di sini", size: 64, weight: 700, lh: 1.12, ls: -1, autoFit: true },
  image: { w: 1080, h: 1080, fill: "#2A2D33", media: "image" },
  badge: { w: 900, h: 44, size: 22, weight: 700, fill: "#F1FF32", radius: 8, gap: 12, padX: 14 },
  logo: { w: 320, h: 80, variant: "dual", align: "center" },
  footer: { w: 600, h: 34, size: 20, align: "right" },
  // Reels: where the source video goes (cut to fill the box); in images it shows the main photo.
  video: { w: 1080, h: 1080, fill: "#111111" },
  // Kaca: a frosted pane over whatever is behind it (photo, video, other layers); `fill` is its tint.
  glass: { w: 960, h: 420, fill: "#FFFFFF", radius: 64, blur: 46, tint: .2, shadow: 80 },
  // Latar buram: the main photo (in Reels: the video itself) blurred and darkened, as a wallpaper.
  backdrop: { x: 0, y: 0, w: 1080, h: 1920, fill: "#1B1B1F", blur: 60, dim: .25 },
  icon: { w: 160, h: 160, color: "#111111", weight: 400, icon: DEFAULT_LAYER_ICON },
  // Gambar tetap: shown whole by default (a sticker keeps its outline).
  picture: { w: 400, h: 400, fit: "contain" },
};
const BASE: Omit<Layer, "id" | "type" | "name"> = {
  x: 0, y: 0, w: 200, h: 200, rot: 0, opacity: 1, hidden: false, locked: false,
  fill: "transparent", radius: 0, stroke: "#000000", strokeW: 0, shadow: 0,
  grad: "", fill2: "#FFFFFF", gradAngle: 180, icon: "", src: "",
  text: "", bind: "", font: "inter", size: 40, weight: 700, color: "#000000", emph: "#000000",
  align: "left", valign: "top", lh: 1.15, ls: 0, upper: false, autoFit: false, pad: 0, gap: 12, padX: 14,
  media: "image", fit: "cover", fx: 50, fy: 50, variant: "dual",
  blur: 0, tint: 0, dim: 0,
  shape: "", pattern: "", hard: 0, mark: "transparent",
  group: "",
};
export const LAYER_NAMES: Record<LayerType, string> = { rect: "Kotak", ellipse: "Lingkaran", line: "Garis", text: "Teks", image: "Foto", badge: "Kategori", logo: "Logo", footer: "Footer", video: "Video", glass: "Kaca", backdrop: "Latar buram", icon: "Ikon", picture: "Gambar tetap" };

/** A new layer of `type` with its defaults, then `over`. */
export function makeLayer(type: LayerType, over: Partial<Layer> = {}, id = `l${Math.random().toString(36).slice(2, 9)}`): Layer {
  const name = over.name || (type === "text" && over.bind ? TEXT_BINDINGS[over.bind] : LAYER_NAMES[type]);
  return { ...BASE, ...LAYER_DEFAULTS[type], ...over, id, type, name };
}

const num = (value: unknown, fallback: number, min: number, max: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const pick = <T extends string>(value: unknown, options: readonly T[], fallback: T): T => (options.includes(value as T) ? (value as T) : fallback);
const color = (value: unknown, fallback: string) => (value === "transparent" || (typeof value === "string" && COLOR.test(value)) ? (value as string) : fallback);
const str = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");

/**
 * A clean copy of an untrusted document (the builder's save, a stored row): unknown keys dropped,
 * numbers clamped, colours and choices checked. Returns an error for what cannot be repaired.
 */
export function normalizeLayerDoc(input: unknown): { doc: LayerDoc } | { error: string } {
  if (!input || typeof input !== "object") return { error: "Template kosong." };
  const raw = input as Record<string, any>;
  const format = pick(raw.format, Object.keys(LAYER_FORMATS) as LayerFormat[], "4:5");
  if (!Array.isArray(raw.layers)) return { error: "Daftar layer tidak ada." };
  const { height } = LAYER_FORMATS[format];
  const seen = new Set<string>();
  const first = normalizeLayers(raw.layers, height, seen);
  if ("error" in first) return first;
  const pages: LayerPage[] = [];
  const pageIds = new Set<string>([""]);
  if (raw.pages !== undefined && !Array.isArray(raw.pages)) return { error: "Daftar halaman tidak valid." };
  if (Array.isArray(raw.pages) && raw.pages.length > MAX_LAYER_PAGES - 1) return { error: `Maksimal ${MAX_LAYER_PAGES} halaman.` };
  for (const [index, page] of (Array.isArray(raw.pages) ? raw.pages : []).entries()) {
    if (!page || typeof page !== "object" || !Array.isArray(page.layers)) continue;
    let id = str(page.id, 24).replace(/[^A-Za-z0-9_-]/g, "");
    if (!id || pageIds.has(id)) id = `p${index + 2}${Math.random().toString(36).slice(2, 6)}`;
    pageIds.add(id);
    const layers = normalizeLayers(page.layers, height, seen);
    if ("error" in layers) return layers;
    pages.push({ id, name: str(page.name, 60) || `Halaman ${index + 2}`, background: color(page.background, "#FFFFFF"), layers: layers.layers });
  }
  const name = str(raw.name, 60);
  return { doc: { version: 1, format, background: color(raw.background, "#FFFFFF"), layers: first.layers, ...(pages.length ? { pages } : {}), ...(name ? { name } : {}) } };
}

function normalizeLayers(list: unknown[], height: number, seen: Set<string>): { layers: Layer[] } | { error: string } {
  if (list.length > MAX_LAYERS) return { error: `Maksimal ${MAX_LAYERS} layer per halaman.` };
  const layers: Layer[] = [];
  for (const item of list as any[]) {
    if (!item || typeof item !== "object" || !(LAYER_TYPES as readonly string[]).includes(item.type)) continue;
    const type = item.type as LayerType;
    let id = str(item.id, 24).replace(/[^A-Za-z0-9_-]/g, "");
    if (!id || seen.has(id)) id = `l${layers.length}${Math.random().toString(36).slice(2, 6)}`;
    seen.add(id);
    const d = makeLayer(type, {}, id);
    layers.push({
      id, type, name: str(item.name, 60) || d.name,
      x: num(item.x, d.x, -2000, 3000), y: num(item.y, d.y, -2000, height + 2000),
      w: num(item.w, d.w, 1, 4000), h: num(item.h, d.h, 1, 4000),
      rot: num(item.rot, 0, -360, 360), opacity: num(item.opacity, 1, 0, 1),
      hidden: item.hidden === true, locked: item.locked === true,
      fill: color(item.fill, d.fill), radius: num(item.radius, d.radius, 0, 2000), stroke: color(item.stroke, d.stroke),
      strokeW: num(item.strokeW, 0, 0, 200), shadow: num(item.shadow, 0, 0, 200),
      grad: pick(item.grad, Object.keys(LAYER_GRADIENTS) as LayerGradient[], ""), fill2: color(item.fill2, "#FFFFFF"), gradAngle: num(item.gradAngle, 180, 0, 360),
      icon: type === "icon" ? pick(item.icon, LAYER_ICON_IDS, DEFAULT_LAYER_ICON) : "",
      src: type === "picture" && isDesignImageKey(item.src) ? item.src : "",
      text: str(item.text, 500), bind: pick(item.bind, Object.keys(TEXT_BINDINGS) as TextBinding[], ""),
      font: isCustomFontId(item.font) ? item.font : pick(item.font, LAYER_FONT_IDS, "inter"), size: num(item.size, d.size, 6, 600), weight: num(item.weight, d.weight, 100, 900),
      color: color(item.color, d.color), emph: color(item.emph, d.emph),
      align: pick(item.align, ["left", "center", "right"] as const, d.align), valign: pick(item.valign, ["top", "center", "bottom"] as const, "top"),
      lh: num(item.lh, d.lh, .6, 3), ls: num(item.ls, d.ls, -20, 40), upper: item.upper === true, autoFit: item.autoFit === true,
      pad: num(item.pad, 0, 0, 400), gap: num(item.gap, d.gap, 0, 200), padX: num(item.padX, d.padX, 0, 200),
      media: pick(item.media, Object.keys(MEDIA_BINDINGS) as MediaBinding[], "image"), fit: pick(item.fit, ["cover", "contain"] as const, d.fit),
      fx: num(item.fx, 50, 0, 100), fy: num(item.fy, 50, 0, 100),
      variant: pick(item.variant, ["dual", "mokultur", "ngobrolin"] as const, "dual"),
      blur: num(item.blur, d.blur, 0, 200), tint: num(item.tint, d.tint, 0, 1), dim: num(item.dim, d.dim, 0, 1),
      shape: pick(item.shape, Object.keys(LAYER_SHAPES) as LayerShape[], ""), pattern: pick(item.pattern, Object.keys(LAYER_PATTERNS) as LayerPattern[], ""),
      hard: num(item.hard, 0, 0, 60), mark: color(item.mark, "transparent"),
      group: str(item.group, 24).trim(),
    });
  }
  return { layers };
}

/**
 * What an output takes from a design: its own copy of the document (later edits of the template
 * leave finished content alone), where it came from, and the canvas size.
 */
export function layerOutputConfig(template: { id: string; name: string; doc: LayerDoc }): Record<string, unknown> {
  const size = layerDocSize(template.doc);
  return {
    layerTemplateId: template.id, layerTemplateName: template.name, layerDoc: template.doc,
    aspectRatio: template.doc.format, width: size.width, height: size.height,
  };
}

/** The canvas size of a document. */
export const layerDocSize = (doc: Pick<LayerDoc, "format">) => LAYER_FORMATS[doc.format] || LAYER_FORMATS["4:5"];
/** Whether a document draws the slide's second image (the editor then offers that slot). */
export const layerDocUsesSecondImage = (doc: LayerDoc) => layerDocPages(doc).some((page) => page.layers.some((l) => l.type === "image" && l.media === "secondaryImage" && !l.hidden));

export interface LayersRenderInput {
  doc: LayerDoc;
  /** The slide content: title, subtitle, badge, source, cropX/cropY, secondaryCropX/Y. */
  content: Record<string, any>;
  images: { primary?: string; secondary?: string; tertiary?: string };
  brand?: WorkspaceBrand;
  logoUrl?: string;
  logoAltUrl?: string;
  footerUrl?: string;
  /** Where the fonts and the design's own pictures (Gambar tetap) load from: empty in the app, the asset origin in the render browsers. */
  fontOrigin?: string;
  imageSlots?: boolean;
  slideId?: string;
  /**
   * Reels: "under" draws the background and the layers below the video layer, "over" the layers
   * above it on a transparent page; the video goes between them. "all" (default) draws everything.
   * "glass" is the mask of the glass layers above the video (white on black): ffmpeg blurs the
   * video under them, which a capture of the page cannot do.
   */
  part?: "all" | "under" | "over" | "glass";
  /**
   * Reels with a timed card (`layersReelCard`): draw only these layers of the part, or the part
   * without them, so the card is a picture of its own that ffmpeg switches on and off.
   */
  only?: string[];
  omit?: string[];
  /** Editor preview: layers shown faint (the card outside its time, while the video is paused). */
  dim?: string[];
  /**
   * Editor preview only: data-preview-task on the layers people edit outside the builder (the
   * bound title, summary, source and handle, the badge, logos, footer and photos/video), and in
   * "over" transparent stand-ins for the layers under the video, so a click there opens that panel.
   */
  hitTargets?: boolean;
}

/**
 * The editor panel a click on a layer opens, where that layer's own controls are: Judul, Teks lain
 * (the summary, the design's own texts and free texts), Sumber, Footer, Kategori, Logo, Gambar /
 * Video (photos, the video, a blurred backdrop) and Kartu (a glass pane). "" for loose decoration
 * (shapes and lines), which is changed in the builder.
 */
export function layerPreviewTask(l: Layer): string {
  if (l.type === "text") return l.bind === "title" ? "judul" : l.bind === "source" ? "sumber" : l.bind === "handle" ? "footer" : "teks";
  return l.type === "badge" ? "kategori" : l.type === "logo" ? "logo" : l.type === "footer" ? "footer" : l.type === "glass" ? "kartu"
    : l.type === "image" || l.type === "video" || l.type === "backdrop" ? "media" : "";
}
/** The layers of a page whose controls live in one panel, in layer order (hidden ones too, so they can be shown again). */
export function layersOfTask(doc: LayerDoc, pageId: unknown, task: string): Layer[] {
  return layerDocPage(doc, pageId).layers.filter((l) => layerPreviewTask(l) === task);
}

/**
 * The shape right behind a logo (Obrolan's avatar circle, a plate under a mark): the nearest rect or
 * ellipse below it whose box holds the logo's middle and is at most 12 times the logo's area. Its
 * colour is the logo's background (Latar logo in the editors). null when something else (a pane, a
 * picture, a large card) is the first thing under the logo. Hidden shapes count, so a background
 * that was switched off can be switched on again.
 */
export function logoBacking(doc: LayerDoc, pageId: unknown, logoId: string): Layer | null {
  const layers = layerDocPage(doc, pageId).layers;
  const at = layers.findIndex((l) => l.id === logoId);
  const logo = layers[at];
  if (!logo || logo.type !== "logo") return null;
  const cx = logo.x + logo.w / 2, cy = logo.y + logo.h / 2;
  for (let i = at - 1; i >= 0; i--) {
    const l = layers[i];
    if (cx < l.x || cx > l.x + l.w || cy < l.y || cy > l.y + l.h) continue;
    if ((l.type === "rect" || l.type === "ellipse") && !l.pattern && l.w * l.h <= logo.w * logo.h * 12) return l;
    if (!l.hidden) return null;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Parts of a design, and the changes a content may make to its own copy (Tata letak in the editors).

/** A part of a page: layers that belong together, with what the editors need to offer for it. */
export interface LayerGroup {
  /** "g:<name>" for a named group, "a:<layer id>" for one found by position. */
  key: string;
  label: string;
  ids: string[];
  glass: string[];
  /** The part's main text (the title if it holds it, else its largest text). */
  mainText: string | null;
  badge: string | null;
  hasVideo: boolean;
  hidden: boolean;
  box: { x: number; y: number; w: number; h: number };
}

const CONTENT_TYPES: LayerType[] = ["text", "badge", "logo", "footer", "image", "video", "glass"];

/**
 * The parts of a page, in layer order. Layers with the same `group` name are one part. A layer
 * without a name joins the glass pane it sits on (by its centre), so designs made before groups
 * existed still have parts; a loose text, category, logo, picture or video is a part of its own.
 * Layers that cover the canvas (a backdrop, a full-bleed picture) and loose decoration are no part.
 */
export function layerGroups(doc: LayerDoc, pageId?: unknown): LayerGroup[] {
  const size = layerDocSize(doc);
  const layers = layerDocPage(doc, pageId).layers;
  const covers = (l: Layer) => l.type === "backdrop" || (l.w >= size.width * .95 && l.h >= size.height * .95);
  const panes = layers.filter((l) => l.type === "glass" && !l.group && !covers(l));
  const keyOf = (l: Layer): string | null => {
    if (l.group) return `g:${l.group}`;
    if (covers(l)) return null;
    if (l.type === "glass") return `a:${l.id}`;
    const cx = l.x + l.w / 2, cy = l.y + l.h / 2;
    const pane = panes.filter((p) => cx >= p.x && cx <= p.x + p.w && cy >= p.y && cy <= p.y + p.h).sort((a, b) => a.w * a.h - b.w * b.h)[0];
    if (pane) return `a:${pane.id}`;
    return CONTENT_TYPES.includes(l.type) ? `a:${l.id}` : null;
  };
  const groups = new Map<string, Layer[]>();
  for (const l of layers) { const key = keyOf(l); if (key) groups.set(key, [...(groups.get(key) || []), l]); }
  return [...groups].map(([key, members]) => {
    const texts = members.filter((l) => l.type === "text");
    const main = texts.find((l) => l.bind === "title") || [...texts].sort((a, b) => b.size - a.size)[0];
    const x = Math.min(...members.map((l) => l.x)), y = Math.min(...members.map((l) => l.y));
    const named = key.startsWith("g:");
    return {
      key, label: named ? key.slice(2) : (members.find((l) => `a:${l.id}` === key) || members[0]).name,
      ids: members.map((l) => l.id), glass: members.filter((l) => l.type === "glass").map((l) => l.id),
      mainText: main?.id ?? null, badge: members.find((l) => l.type === "badge")?.id ?? null,
      hasVideo: members.some((l) => l.type === "video"), hidden: members.every((l) => l.hidden),
      box: { x, y, w: Math.max(...members.map((l) => l.x + l.w)) - x, h: Math.max(...members.map((l) => l.y + l.h)) - y },
    };
  });
}

/** A copy of the document with `change` applied to the layers of one page (never the original). */
function withPageLayers(doc: LayerDoc, pageId: unknown, change: (layer: Layer) => Layer): LayerDoc {
  const id = typeof pageId === "string" ? pageId : "";
  const page = id ? doc.pages?.find((p) => p.id === id) : undefined;
  if (page) return { ...doc, pages: doc.pages!.map((p) => (p === page ? { ...p, layers: p.layers.map(change) } : p)) };
  return { ...doc, layers: doc.layers.map(change) };
}
const groupIds = (doc: LayerDoc, pageId: unknown, key: string) => new Set(layerGroups(doc, pageId).find((g) => g.key === key)?.ids || []);

/** Moves layers by the same distance (export px). */
export function moveLayers(doc: LayerDoc, pageId: unknown, layerIds: Iterable<string>, dx: number, dy: number): LayerDoc {
  const ids = new Set(layerIds);
  return withPageLayers(doc, pageId, (l) => (ids.has(l.id) ? { ...l, x: Math.round(l.x + dx), y: Math.round(l.y + dy) } : l));
}
/** Moves a part: every layer of it by the same distance (export px). */
export const moveLayerGroup = (doc: LayerDoc, pageId: unknown, key: string, dx: number, dy: number): LayerDoc => moveLayers(doc, pageId, groupIds(doc, pageId, key), dx, dy);

/**
 * Scales layers together: boxes, type sizes, corners, paddings, outlines and shadows. Around the
 * centre of the area they cover, or with anchor "top" keeping that area's top edge and its middle
 * (it grows downward and to both sides, the way Classic White's video does).
 */
export function scaleLayers(doc: LayerDoc, pageId: unknown, layerIds: Iterable<string>, factor: number, anchor: "center" | "top" = "center"): LayerDoc {
  const ids = new Set(layerIds);
  const members = layerDocPage(doc, pageId).layers.filter((l) => ids.has(l.id));
  if (!members.length || !(factor > 0) || factor === 1) return doc;
  const x0 = Math.min(...members.map((l) => l.x)), y0 = Math.min(...members.map((l) => l.y));
  const cx = (x0 + Math.max(...members.map((l) => l.x + l.w))) / 2, cy = anchor === "top" ? y0 : (y0 + Math.max(...members.map((l) => l.y + l.h))) / 2;
  const k = (value: number) => Math.round(value * factor);
  return withPageLayers(doc, pageId, (l) => (ids.has(l.id) ? {
    ...l, x: Math.round(cx + (l.x - cx) * factor), y: Math.round(cy + (l.y - cy) * factor), w: Math.max(1, k(l.w)), h: Math.max(1, k(l.h)),
    size: Math.max(6, k(l.size)), radius: k(l.radius), pad: k(l.pad), padX: k(l.padX), gap: k(l.gap), strokeW: k(l.strokeW), hard: k(l.hard), shadow: k(l.shadow),
    ls: +(l.ls * factor).toFixed(2),
  } : l));
}

/**
 * The same design on another canvas (4:5, 1:1, 9:16; the width is always 1080 px), for "Buat
 * ukuran lain" and the builder's canvas switch. What spans the canvas (a wallpaper, a photo or
 * panel at least half its height) is stretched with it. Everything else stays in clusters (a named
 * part, or a shape with what sits on it) that keep their place against the nearest edge: the top
 * third stays near the top, the bottom third near the bottom, the middle in the middle. On a
 * shorter canvas the clusters also shrink a little (boxes and type together), so less overlaps;
 * on a taller one they keep their size. It is a first layout to tidy, not a finished one.
 */
export function resizeLayerDoc(doc: LayerDoc, format: LayerFormat): LayerDoc {
  if (!LAYER_FORMATS[format] || format === doc.format) return doc;
  const { width, height: from } = layerDocSize(doc);
  const to = LAYER_FORMATS[format].height, k = to / from, s = k < 1 ? Math.sqrt(k) : 1;
  const stretches = (l: Layer) => l.type === "backdrop" || (["image", "video", "rect", "glass", "picture"].includes(l.type) && l.h >= from * .5);
  const resize = (layers: Layer[]): Layer[] => {
    const loose = layers.filter((l) => !stretches(l));
    // Clusters: layers of one named part, and a layer whose middle lies on another one.
    const parent = new Map(loose.map((l) => [l.id, l.id]));
    const root = (id: string): string => { let at = id; while (parent.get(at) !== at) at = parent.get(at)!; return at; };
    for (const a of loose) for (const b of loose) {
      if (a === b) continue;
      const cx = a.x + a.w / 2, cy = a.y + a.h / 2;
      const on = cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h && b.w * b.h >= a.w * a.h;
      if (on || (a.group && a.group === b.group)) parent.set(root(a.id), root(b.id));
    }
    const clusters = new Map<string, Layer[]>();
    for (const l of loose) clusters.set(root(l.id), [...(clusters.get(root(l.id)) || []), l]);
    const placed = new Map<string, Layer>();
    for (const members of clusters.values()) {
      const x0 = Math.min(...members.map((l) => l.x)), x1 = Math.max(...members.map((l) => l.x + l.w));
      const y0 = Math.min(...members.map((l) => l.y)), y1 = Math.max(...members.map((l) => l.y + l.h));
      const w = (x1 - x0) * s, h = (y1 - y0) * s, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      let top = cy < from / 3 ? y0 * k : cy > (from * 2) / 3 ? to - (from - y1) * k - h : cy * k - h / 2;
      // What was inside the frame stays inside it.
      if (y0 >= 0 && y1 <= from && h <= to) top = Math.min(Math.max(top, 0), to - h);
      const left = cx < width / 3 ? x0 : cx > (width * 2) / 3 ? x1 - w : cx - w / 2;
      const r = (value: number) => Math.round(value * s);
      for (const l of members) placed.set(l.id, {
        ...l, x: Math.round(left + (l.x - x0) * s), y: Math.round(top + (l.y - y0) * s), w: Math.max(1, r(l.w)), h: Math.max(1, r(l.h)),
        size: Math.max(6, r(l.size)), radius: r(l.radius), pad: r(l.pad), padX: r(l.padX), gap: r(l.gap), strokeW: r(l.strokeW), hard: r(l.hard), shadow: r(l.shadow),
        ls: +(l.ls * s).toFixed(2),
      });
    }
    return layers.map((l) => placed.get(l.id) ?? { ...l, y: Math.round(l.y * k), h: Math.max(1, Math.round(l.h * k)) });
  };
  return { ...doc, format, layers: resize(doc.layers), ...(doc.pages ? { pages: doc.pages.map((page) => ({ ...page, layers: resize(page.layers) })) } : {}) };
}

/** The canvas closest to a picture's proportions. */
export function nearestLayerFormat(width: number, height: number): LayerFormat {
  const ratio = width > 0 && height > 0 ? height / width : 1.25;
  return (Object.keys(LAYER_FORMATS) as LayerFormat[]).reduce((best, key) => {
    const off = (format: LayerFormat) => Math.abs(Math.log(LAYER_FORMATS[format].height / LAYER_FORMATS[format].width / ratio));
    return off(key) < off(best) ? key : best;
  });
}

/**
 * Impor desain: finished pictures (a design exported from Canva or Figma) as a builder design.
 * Each picture is one page, filling the canvas as a locked Gambar tetap at the back; the canvas is
 * the one closest to the first picture. Texts and photos that change per content are then added
 * on top in the builder.
 */
export function layerDocFromImages(images: ReadonlyArray<{ src: string; width: number; height: number }>): LayerDoc {
  const usable = images.filter((image) => isDesignImageKey(image.src)).slice(0, MAX_LAYER_PAGES);
  const format = usable.length ? nearestLayerFormat(usable[0].width, usable[0].height) : "4:5";
  const { width, height } = LAYER_FORMATS[format];
  const pageOf = (image: { src: string }, index: number) => [makeLayer("picture", { name: "Desain impor", src: image.src, x: 0, y: 0, w: width, h: height, fit: "cover", locked: true }, `imp${index + 1}`)];
  const pages = usable.slice(1).map((image, index) => ({ id: `imp-p${index + 2}`, name: `Halaman ${index + 2}`, background: "#FFFFFF", layers: pageOf(image, index + 1) }));
  return { version: 1, format, background: "#FFFFFF", layers: usable.length ? pageOf(usable[0], 0) : [], ...(pages.length ? { pages } : {}) };
}

/** Sets fields on layers of a page (a font, a colour, a pane's blur, hidden). */
export function patchLayers(doc: LayerDoc, pageId: unknown, layerIds: Iterable<string>, patch: Partial<Layer>): LayerDoc {
  const ids = new Set(layerIds);
  return withPageLayers(doc, pageId, (l) => (ids.has(l.id) ? { ...l, ...patch, id: l.id, type: l.type } : l));
}

/** The layers that go with one layer: its part (a card with what sits on it), or just itself. */
export function partOfLayer(doc: LayerDoc, pageId: unknown, layerId: string): string[] {
  return layerGroups(doc, pageId).find((g) => g.ids.includes(layerId))?.ids ?? [layerId];
}

/**
 * What a change of one layer's height takes along (`stretchLayer`). Within the layer's part: a
 * pane or shape behind or around it (one that spans most of its height) grows with it, what
 * starts below it moves, and what lies on it keeps its place against the nearer edge (low on it
 * moves, high on it stays). Other parts move as a whole: those that start on its lower half, and,
 * when the part's lower edge moves, all that start below its middle. Layers that cover the canvas never do.
 */
function stretchPlan(doc: LayerDoc, pageId: unknown, layerId: string): { target: Layer; grow: Set<string>; shift: Set<string>; room: number } | null {
  const size = layerDocSize(doc);
  const layers = layerDocPage(doc, pageId).layers;
  const target = layers.find((l) => l.id === layerId);
  if (!target) return null;
  const covers = (l: Layer) => l.type === "backdrop" || (l.w >= size.width * .95 && l.h >= size.height * .95);
  const parts = layerGroups(doc, pageId);
  const own = new Set(parts.find((g) => g.ids.includes(layerId))?.ids ?? [layerId]);
  const top = target.y, bottom = target.y + target.h, middle = top + target.h / 2, centre = target.x + target.w / 2;
  const grow = new Set<string>(), shift = new Set<string>();
  const others = layers.filter((l) => l.id !== layerId && !covers(l));
  for (const l of others.filter((item) => own.has(item.id))) {
    const shared = Math.min(bottom, l.y + l.h) - Math.max(top, l.y);
    if (l.y >= bottom - 1) shift.add(l.id);
    else if (["glass", "rect", "ellipse", "image"].includes(l.type) && shared >= target.h * .8 && l.x <= centre && l.x + l.w >= centre) grow.add(l.id);
    else if (shared > 0 && l.y + l.h / 2 > middle) shift.add(l.id);
  }
  const members = layers.filter((l) => l.id === layerId || (own.has(l.id) && !covers(l)));
  const partBottom = Math.max(...members.map((l) => l.y + l.h));
  const edgeMoves = members.some((l) => l.y + l.h >= partBottom - 1 && (l.id === layerId || grow.has(l.id) || shift.has(l.id)));
  // The other parts, each as a whole, and the loose layers that belong to none.
  const grouped = new Set(parts.flatMap((g) => g.ids));
  const units = [...parts.filter((g) => !g.ids.includes(layerId)).map((g) => g.ids), ...others.filter((l) => !grouped.has(l.id) && !own.has(l.id)).map((l) => [l.id])];
  for (const ids of units) {
    const unit = others.filter((l) => ids.includes(l.id));
    if (!unit.length) continue;
    const start = Math.min(...unit.map((l) => l.y));
    if (start > middle && (edgeMoves || start < bottom)) for (const l of unit) shift.add(l.id);
  }
  const lowest = Math.max(bottom, ...others.filter((l) => grow.has(l.id) || shift.has(l.id)).map((l) => l.y + l.h));
  return { target, grow, shift, room: Math.max(0, Math.round(size.height - lowest)) };
}
/** How much taller (export px) a layer can become before something it takes along would leave the frame. */
export const layerStretchRoom = (doc: LayerDoc, pageId: unknown, layerId: string): number => stretchPlan(doc, pageId, layerId)?.room ?? 0;
/**
 * Gives a picture or video another height from its top edge, the way Classic White's video box
 * does: its sides, corners and top stay, the texts under it move by what it gained, and the card
 * it sits on gains the same. It grows only as far as nothing it takes along leaves the frame.
 */
export function stretchLayer(doc: LayerDoc, pageId: unknown, layerId: string, height: number): LayerDoc {
  const plan = stretchPlan(doc, pageId, layerId);
  if (!plan || !Number.isFinite(height)) return doc;
  const wanted = Math.max(1, Math.round(height)) - plan.target.h;
  const delta = wanted > 0 ? Math.min(wanted, plan.room) : wanted;
  if (!delta) return doc;
  return withPageLayers(doc, pageId, (l) => {
    if (l.id === layerId || plan.grow.has(l.id)) return { ...l, h: Math.max(1, l.h + delta) };
    return plan.shift.has(l.id) ? { ...l, y: l.y + delta } : l;
  });
}

/** Scales a part around its own centre: boxes, type sizes, corners, paddings, outlines and shadows together. */
export const scaleLayerGroup = (doc: LayerDoc, pageId: unknown, key: string, factor: number, anchor: "center" | "top" = "center"): LayerDoc => scaleLayers(doc, pageId, groupIds(doc, pageId, key), factor, anchor);

/** Sets fields on the named layers of a part (a font, a colour, a pane's blur, hidden). */
export function patchLayerGroup(doc: LayerDoc, pageId: unknown, key: string, layerIds: string[], patch: Partial<Layer>): LayerDoc {
  const ids = groupIds(doc, pageId, key);
  const wanted = new Set(layerIds.filter((id) => ids.has(id)));
  return withPageLayers(doc, pageId, (l) => (wanted.has(l.id) ? { ...l, ...patch, id: l.id, type: l.type } : l));
}

/**
 * A content's own copy of a design as changed in an editor: cleaned like any document, on the
 * same canvas as before, and a reel keeps its video layer.
 */
export function acceptOwnLayerDoc(current: unknown, requested: unknown): { doc: LayerDoc } | { error: string } {
  const next = normalizeLayerDoc(requested);
  if ("error" in next) return next;
  const before = normalizeLayerDoc(current);
  if ("doc" in before) {
    if (before.doc.format !== next.doc.format) return { error: "Ukuran kanvas desain tidak bisa diubah dari sini." };
    if (before.doc.layers.some((l) => l.type === "video") && !next.doc.layers.some((l) => l.type === "video")) return { error: "Layer Video tidak boleh dihapus dari desain Reels." };
  }
  return next;
}

/** Reels built from a design: the bank row (type video) and its layout style. */
export const LAYERS_REEL_TEMPLATE_ID = "tmpl_layers_reel";
export const LAYERS_REEL_STYLE = "layers-reel";
export const isLayersReel = (value: unknown) => value === LAYERS_REEL_STYLE || value === LAYERS_REEL_TEMPLATE_ID;
export const LAYERS_REEL_TEMPLATE: TemplateDefinition = {
  id: LAYERS_REEL_TEMPLATE_ID,
  slug: LAYERS_REEL_STYLE,
  name: "Template buatan (Reels)",
  type: "video",
  renderer: "html",
  dimensions: { width: 1080, height: 1920 },
};

/** Where a reel's video goes: the first visible video layer of the first page, else the whole canvas. */
export function layersReelVideoBox(doc: LayerDoc): { x: number; y: number; w: number; h: number; radius: number; fx: number; fy: number; fit: "cover" | "contain"; fromLayer: boolean } {
  const size = layerDocSize(doc);
  const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);
  const layer = doc.layers.find((l) => l.type === "video" && !l.hidden);
  if (!layer) return { x: 0, y: 0, w: size.width, h: size.height, radius: 0, fx: 50, fy: 50, fit: "cover", fromLayer: false };
  return { x: Math.round(layer.x), y: Math.round(layer.y), w: even(layer.w), h: even(layer.h), radius: Math.round(Math.min(layer.radius, layer.w / 2, layer.h / 2)), fx: layer.fx, fy: layer.fy, fit: layer.fit, fromLayer: true };
}

/**
 * The floating card of a design reel: the part that holds the title (without a title, the largest
 * part with glass), when every visible layer of it lies above the video. Only such a card can
 * have a time of its own (Waktu kartu); a card the video sits in has none: [].
 */
export function layersReelCard(doc: LayerDoc): string[] {
  const layers = doc.layers;
  const videoAt = layers.findIndex((l) => l.type === "video" && !l.hidden);
  if (videoAt < 0) return [];
  const parts = layerGroups(doc).map((g) => layers.filter((l) => g.ids.includes(l.id) && !l.hidden)).filter((members) => members.length);
  const area = (members: Layer[]) => Math.max(0, ...members.filter((l) => l.type === "glass").map((l) => l.w * l.h));
  const card = parts.find((members) => members.some((l) => l.type === "text" && l.bind === "title"))
    ?? parts.filter((members) => area(members) > 0).sort((a, b) => area(b) - area(a))[0];
  return card && card.every((l) => layers.indexOf(l) > videoAt) ? card.map((l) => l.id) : [];
}
/**
 * When the floating card shows (seconds of the video), from the output's `layerCardStart` and
 * `layerCardDuration` (no duration: to the end). null: the whole video, which is the default.
 */
export function layersReelCardWindow(config: Record<string, unknown> | null | undefined, duration: number): { start: number; end: number } | null {
  const total = Number.isFinite(duration) && duration > 0 ? duration : 0;
  const from = Number(config?.layerCardStart), length = Number(config?.layerCardDuration);
  const start = Math.min(total, Number.isFinite(from) && from > 0 ? from : 0);
  const end = config?.layerCardDuration != null && Number.isFinite(length) && length > 0 ? Math.min(total, start + length) : total;
  if (start <= 0 && end >= total) return null;
  const round = (value: number) => Math.round(value * 1000) / 1000;
  return { start: round(start), end: round(Math.max(start, end)) };
}

/** What ffmpeg has to make for a design reel: the blurred wallpaper of the video, and the blur under glass. */
export interface LayersReelEffects {
  backdrop: { blur: number; dim: number } | null;
  /** `box`: the part of the canvas the panes cover plus room for the blur (even numbers), so ffmpeg blurs only that. */
  glass: { blur: number; box: { x: number; y: number; w: number; h: number } } | null;
}
export function layersReelEffects(doc: LayerDoc): LayersReelEffects {
  const visible = doc.layers.filter((l) => !l.hidden);
  const videoAt = visible.findIndex((l) => l.type === "video");
  // A backdrop counts below the video layer; glass counts above it (all of it when the video fills the canvas).
  const wall = videoAt >= 0 ? visible.slice(0, videoAt).find((l) => l.type === "backdrop") : undefined;
  const panes = visible.slice(videoAt + 1).filter((l) => l.type === "glass" && l.blur > 0);
  const size = layerDocSize(doc);
  let glass: LayersReelEffects["glass"] = null;
  if (panes.length) {
    const blur = Math.max(...panes.map((l) => l.blur));
    // A turned pane reaches outside its box: then the whole canvas. Else the panes' area and twice
    // the blur around it, so the blur at a pane's edge still sees what lies beside it.
    const turned = panes.some((l) => l.rot % 180 !== 0);
    const room = Math.ceil(blur * 2);
    const even = (value: number) => Math.floor(value / 2) * 2;
    const x0 = turned ? 0 : Math.max(0, even(Math.min(...panes.map((l) => l.x)) - room));
    const y0 = turned ? 0 : Math.max(0, even(Math.min(...panes.map((l) => l.y)) - room));
    const x1 = turned ? size.width : Math.min(size.width, even(Math.max(...panes.map((l) => l.x + l.w)) + room + 1));
    const y1 = turned ? size.height : Math.min(size.height, even(Math.max(...panes.map((l) => l.y + l.h)) + room + 1));
    glass = { blur, box: { x: x0, y: y0, w: Math.max(2, x1 - x0), h: Math.max(2, y1 - y0) } };
  }
  return { backdrop: wall ? { blur: wall.blur, dim: wall.dim } : null, glass };
}

/**
 * ffmpeg graph for a design reel. Inputs: 0 the media, 1 the under layer, 2 the over layer, then
 * the rounded mask of the video box (when it has a radius), then the glass mask (when glass sits
 * above the video).
 * Built for speed on a full-canvas video: the media is cut to the box's shape before it is scaled,
 * and everything is composed in YUV (no RGB round trip per frame). Blurs run at a quarter of the
 * size (a CSS blur of N px is a gaussian of sigma N), then scale back.
 */
export function layersReelFilter(
  doc: LayerDoc, mediaFocus: { x?: unknown; y?: unknown } = {}, card: { ids: string[]; start: number; end: number; windows?: Array<{ start: number; end: number }> } | null = null,
): { graph: string; mask: boolean; glassMask: boolean; cardGlassMask: boolean; cardOver: boolean } {
  const box = layersReelVideoBox(doc);
  const fx = layersReelEffects(doc);
  // A timed card (Waktu kartu): its panes get a glass mask of their own and its layers a picture of
  // their own, both switched on only inside the window. Inputs then follow in this order: the box
  // mask, the glass mask of the other panes, the card's glass mask, the card's picture.
  const shownLayers = doc.layers.filter((l) => !l.hidden);
  const panes = shownLayers.slice(shownLayers.findIndex((l) => l.type === "video") + 1).filter((l) => l.type === "glass" && l.blur > 0);
  const cardPanes = card ? panes.filter((l) => card.ids.includes(l.id)) : [];
  const glassMask = Boolean(fx.glass) && panes.length > cardPanes.length;
  const cardGlassMask = Boolean(fx.glass) && cardPanes.length > 0;
  const shown = card?.windows ? shownBetween(card.windows) : card && card.end > card.start ? `gte(t,${+card.start.toFixed(3)})*lt(t,${+card.end.toFixed(3)})` : "0";
  const { width: W, height: H } = layerDocSize(doc);
  const q = (value: number) => Math.max(2, Math.round(value / 8) * 2);
  const sigma = (blur: number) => +(Math.max(1, blur) / 4).toFixed(2);
  const focus = { x: (num(mediaFocus.x, box.fx, 0, 100) / 100).toFixed(4), y: (num(mediaFocus.y, box.fy, 0, 100) / 100).toFixed(4) };
  // Cut the source to the target's shape around the focus point, then scale: same picture as
  // scale-then-crop, with far fewer pixels to scale.
  const cover = (w: number, h: number, at = focus) => `crop=w='min(iw,ih*${w}/${h})':h='min(ih,iw*${h}/${w})':x='(iw-ow)*${at.x}':y='(ih-oh)*${at.y}',scale=${w}:${h}`;
  const fit = box.fit === "contain"
    ? `scale=${box.w}:${box.h}:force_original_aspect_ratio=decrease,format=yuva420p,pad=${box.w}:${box.h}:(ow-iw)/2:(oh-ih)/2:color=black@0`
    : cover(box.w, box.h);
  const mask = box.radius > 0;
  let nextInput = mask ? 4 : 3;
  const glassIn = glassMask ? nextInput++ : -1, cardGlassIn = cardGlassMask ? nextInput++ : -1, cardOverIn = card ? nextInput++ : -1;
  const parts: string[] = [];
  const source = fx.backdrop ? "[src]" : "[0:v]";
  if (fx.backdrop) parts.push("[0:v]split=2[src][bsrc]");
  parts.push(mask ? `${source}${fit},setsar=1[fit];[3:v]format=gray,scale=${box.w}:${box.h}[m];[fit][m]alphamerge[vid]` : `${source}${fit},setsar=1[vid]`);
  if (fx.backdrop) {
    // The wallpaper: the media itself, filling the canvas, blurred small and darkened.
    parts.push(`[bsrc]${cover(q(W), q(H), { x: "0.5000", y: "0.5000" })},gblur=sigma=${sigma(fx.backdrop.blur)},eq=saturation=1.6,lutyuv=y=val*${+(1 - fx.backdrop.dim).toFixed(3)},scale=${W}:${H}:flags=bilinear,setsar=1[wall]`);
    parts.push("[wall][1:v]overlay=0:0:format=yuv420[under]");
  } else {
    parts.push("[1:v]format=yuv420p[under]");
  }
  parts.push(`[under][vid]overlay=${box.x}:${box.y}:format=yuv420[mid]`);
  let top = "[mid]";
  if (fx.glass) {
    // Only the panes' area is blurred (cut out, blurred small, scaled back), then laid back through the mask.
    const { x, y, w, h } = fx.glass.box;
    const cut = `crop=${w}:${h}:${x}:${y}`;
    const blurred = `[mid]split=2[m1][m2];[m2]${cut},scale=${q(w)}:${q(h)},gblur=sigma=${sigma(fx.glass.blur)},eq=saturation=1.6,scale=${w}:${h}:flags=bilinear`;
    const always = `[${glassIn}:v]${cut},format=gray[gm];[gb][gm]alphamerge[gl];[m1][gl]overlay=${x}:${y}:format=yuv420`;
    const timed = (from: string, base: string) => `[${cardGlassIn}:v]${cut},format=gray[cm];${from}[cm]alphamerge[cl];${base}[cl]overlay=${x}:${y}:format=yuv420:enable='${shown}'[mid2]`;
    if (glassMask && cardGlassMask) parts.push(`${blurred},split=2[gb][gb2];${always}[mida];${timed("[gb2]", "[mida]")}`);
    else if (cardGlassMask) parts.push(`${blurred}[gb];${timed("[gb]", "[m1]")}`);
    else parts.push(`${blurred}[gb];${always}[mid2]`);
    top = "[mid2]";
  }
  parts.push(card
    ? `${top}[2:v]overlay=0:0:format=yuv420[rest];[rest][${cardOverIn}:v]overlay=0:0:format=yuv420:enable='${shown}',format=yuv420p[out]`
    : `${top}[2:v]overlay=0:0:format=yuv420,format=yuv420p[out]`);
  return { graph: parts.join(";"), mask, glassMask, cardGlassMask, cardOver: Boolean(card) };
}

/**
 * The same graph for any video box (export px, even sizes; focus in percent): the design reels and
 * the Kutipan reel (clean-reels.ts).
 */
export function reelBoxFilter(box: { x: number; y: number; w: number; h: number; radius: number; fx: number; fy: number; fit: "cover" | "contain" }): { graph: string; mask: boolean } {
  const fx = box.fx / 100, fy = box.fy / 100;
  const fit = box.fit === "contain"
    ? `scale=${box.w}:${box.h}:force_original_aspect_ratio=decrease,pad=${box.w}:${box.h}:(ow-iw)/2:(oh-ih)/2:color=black@0,format=rgba`
    : `scale=${box.w}:${box.h}:force_original_aspect_ratio=increase,crop=${box.w}:${box.h}:(iw-${box.w})*${fx.toFixed(4)}:(ih-${box.h})*${fy.toFixed(4)},format=rgba`;
  const mask = box.radius > 0;
  const video = mask ? `[0:v]${fit},setsar=1[fit];[3:v]format=gray,scale=${box.w}:${box.h}[m];[fit][m]alphamerge[vid]` : `[0:v]${fit},setsar=1[vid]`;
  return { graph: `${video};[1:v]format=rgba[under];[under][vid]overlay=${box.x}:${box.y}:format=auto[mid];[mid][2:v]overlay=0:0:format=auto,format=yuv420p[out]`, mask };
}

/** 1080 px canvas units as container widths, so the design scales with its frame. */
const u = (px: number) => `${+(px / 10.8).toFixed(4)}cqw`;
const fontStack = (id: string) => fontStackIn(LAYER_FONT_OPTIONS, id);
const flex = (align: string) => (align === "right" ? "flex-end" : align === "center" ? "center" : "flex-start");

/** The text a layer shows for this content. */
export function layerText(layer: Layer, content: Record<string, any>, brand: WorkspaceBrand = EMPTY_BRAND): string {
  if (layer.bind === "handle") return brand.instagram || "";
  // A text of the design's own: what this content says, else the design's sample text.
  if (isExtraBinding(layer.bind)) return String(content[layer.bind] ?? "").trim() ? String(content[layer.bind]) : layer.text;
  if (layer.bind) return String(content[layer.bind] ?? "");
  return layer.text;
}

/** The design's own texts a page asks each content for: once per binding, in layer order. */
export function layerDocExtraFields(doc: LayerDoc, pageId?: unknown): Array<{ bind: TextBinding; label: string; sample: string }> {
  const seen = new Set<string>();
  const fields: Array<{ bind: TextBinding; label: string; sample: string }> = [];
  for (const l of layerDocPage(doc, pageId).layers) {
    if (l.type !== "text" || l.hidden || !isExtraBinding(l.bind) || seen.has(l.bind)) continue;
    seen.add(l.bind);
    fields.push({ bind: l.bind, label: l.name || TEXT_BINDINGS[l.bind], sample: l.text });
  }
  return fields;
}

export function renderLayersHtml(input: LayersRenderInput): string {
  const { doc, content } = input;
  const brand = input.brand || EMPTY_BRAND;
  const size = layerDocSize(doc);
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const page = layerDocPage(doc, content.layerPage);
  const part = input.part || "all";
  const visible = page.layers.filter((l) => !l.hidden);
  let shown = visible;
  const videoAt = shown.findIndex((l) => l.type === "video");
  // Reels with a backdrop: ffmpeg lays the blurred video under everything, so the bottom capture is
  // see-through and starts above the backdrop layer.
  const wallAt = videoAt >= 0 ? shown.slice(0, videoAt).findIndex((l) => l.type === "backdrop") : -1;
  if (part === "under") shown = videoAt >= 0 ? shown.slice(wallAt + 1, videoAt) : [];
  if (part === "over" || part === "glass") shown = videoAt >= 0 ? shown.slice(videoAt + 1) : shown;
  if (input.only) shown = shown.filter((l) => input.only!.includes(l.id));
  if (input.omit) shown = shown.filter((l) => !input.omit!.includes(l.id));
  if (input.dim?.length) shown = shown.map((l) => (input.dim!.includes(l.id) ? { ...l, opacity: l.opacity * .35 } : l));
  if (part === "glass") return glassMaskHtml(shown.filter((l) => l.type === "glass" && l.blur > 0), size);
  const background = part === "over" || (part === "under" && wallAt >= 0) ? "transparent" : page.background;
  // Editor preview: the layers under the video, and the video box, stay clickable through the top frame.
  const standIns = input.hitTargets && part === "over" && videoAt >= 0
    ? visible.slice(0, videoAt + 1).map((l) => { const task = layerPreviewTask(l); return task ? `<div class="ly" data-layer="${esc(l.id)}" data-preview-task="${task}" style="${[...layerBox(l), `border-radius:${u(l.radius)}`].join(";")}"></div>` : ""; }).join("")
    : "";
  const body = standIns + shown.map((l) => layerHtml(l, input, brand, slots)).join("");
  return withOptionalFonts(`<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
${editorialFontCss(input.fontOrigin)}
*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:Inter,Arial,sans-serif}
main{position:relative;width:100%;aspect-ratio:${size.width}/${size.height};overflow:hidden}
.ly{position:absolute;transform-origin:50% 50%}
.ly>img{display:block;width:100%;height:100%;border-radius:inherit}
.tx{display:flex;flex-direction:column;width:100%;height:100%;overflow:hidden}
.tx>div{white-space:pre-wrap;overflow-wrap:anywhere}
.chips{display:flex;flex-wrap:wrap;align-content:flex-start;width:100%;height:100%;overflow:hidden}
.chips>span{display:inline-flex;align-items:center;line-height:1;white-space:nowrap}
.logos{display:flex;align-items:center;width:100%;height:100%}
.logos img{height:100%;max-width:100%;object-fit:contain;flex:none}
.foot{display:flex;align-items:center;width:100%;height:100%;overflow:hidden}
.foot img{height:100%;max-width:100%;object-fit:contain}
</style>${imageSlotHead(slots.on)}</head><body><main data-design="layers" data-format="${doc.format}" data-adaptive-frame style="background:${background}">${body}</main>${FIT_SCRIPT}</body></html>`);
}

/** The cuts drawn with a clip path (percent of the box): boxes and photos take them. */
export const LAYER_CUTS: Partial<Record<LayerShape, string>> = {
  triangle: "polygon(50% 0,100% 100%,0 100%)",
  diamond: "polygon(50% 0,100% 50%,50% 100%,0 50%)",
  hexagon: "polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)",
  star: "polygon(50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)",
  arrow: "polygon(0 30%,60% 30%,60% 0,100% 50%,60% 100%,60% 70%,0 70%)",
};
const BURST_PATH = "polygon(50% 0,59% 14%,73% 5%,76% 21%,93% 18%,88% 34%,100% 42%,89% 53%,98% 66%,83% 70%,84% 87%,68% 83%,61% 98%,50% 86%,39% 98%,32% 83%,16% 87%,17% 70%,2% 66%,11% 53%,0 42%,12% 34%,7% 18%,24% 21%,27% 5%,41% 14%)";
const TORN_PATH = "polygon(0 4%,4% 0,9% 3%,15% 0,22% 4%,29% 1%,36% 4%,44% 0,52% 3%,60% 0,68% 4%,76% 1%,84% 4%,91% 0,96% 3%,100% 1%,100% 96%,96% 100%,90% 97%,83% 100%,75% 96%,67% 100%,59% 97%,51% 100%,43% 96%,35% 100%,27% 97%,19% 100%,11% 96%,5% 100%,0 97%)";

LAYER_CUTS.burst = BURST_PATH;
LAYER_CUTS.torn = TORN_PATH;

/** The glass layers as white boxes on black: where ffmpeg puts the blurred video (Reels). */
function glassMaskHtml(panes: Layer[], size: { width: number; height: number }): string {
  const boxes = panes.map((l) => `<div class="ly" style="${[...layerBox({ ...l, opacity: 1 }), `border-radius:${u(l.radius)}`, "background:#fff"].join(";")}"></div>`).join("");
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size}main{position:relative;width:100%;aspect-ratio:${size.width}/${size.height};overflow:hidden}.ly{position:absolute;transform-origin:50% 50%}</style></head><body><main data-design="layers-glass-mask" style="background:#000">${boxes}</main></body></html>`;
}

/** "#RRGGBB" (or with alpha) as "r,g,b" for rgba(). */
const rgbOf = (hex: string): [number, number, number] => {
  const value = /^#[0-9a-f]{6}/i.test(hex) ? hex : "#FFFFFF";
  return [parseInt(value.slice(1, 3), 16), parseInt(value.slice(3, 5), 16), parseInt(value.slice(5, 7), 16)];
};

/** A layer's place, turn and opacity (export px as container widths). */
function layerBox(l: Layer): string[] {
  const box = [`left:${u(l.x)}`, `top:${u(l.y)}`, `width:${u(l.w)}`, `height:${u(l.h)}`];
  if (l.rot) box.push(`transform:rotate(${l.rot}deg)`);
  if (l.opacity < 1) box.push(`opacity:${l.opacity}`);
  return box;
}

function layerHtml(l: Layer, input: LayersRenderInput, brand: WorkspaceBrand, slots: SlideSlots): string {
  const box = layerBox(l);
  // The surface: the fill, or a pattern drawn over it.
  const surface = (): string | null => {
    // Gradasi: the second colour joins the first; patterns are drawn over it like over a plain fill.
    const fill = l.grad && l.fill !== "transparent"
      ? (l.grad === "radial" ? `radial-gradient(circle at 50% 50%,${l.fill},${l.fill2})` : `linear-gradient(${l.gradAngle}deg,${l.fill},${l.fill2})`)
      : l.fill;
    switch (l.pattern) {
      case "halftone": return `radial-gradient(circle,rgba(17,17,17,.2) ${u(2.4)},transparent ${u(2.9)}) 0 0/${u(22)} ${u(22)},${fill}`;
      case "scanlines": return `repeating-linear-gradient(0deg,rgba(0,0,0,.22) 0 ${u(3)},transparent ${u(3)} ${u(7)}),${fill}`;
      case "vignette": return `radial-gradient(120% 90% at 50% 50%,transparent 55%,rgba(0,0,0,.62) 100%),${fill}`;
      case "tracking": return `repeating-linear-gradient(90deg,rgba(255,255,255,.55) 0 ${u(3)},rgba(120,220,255,.3) ${u(3)} ${u(9)},transparent ${u(9)} ${u(17)})`;
      case "foil": return "linear-gradient(135deg,#FFE86A,#FF9BD2 22%,#9BE7FF 44%,#B6FFB0 62%,#FFE86A 80%,#C9A7FF)";
      case "paper": return `radial-gradient(circle at 20% 30%,rgba(255,255,255,.35),transparent 40%),radial-gradient(circle at 80% 75%,rgba(120,90,40,.18),transparent 45%),repeating-linear-gradient(0deg,rgba(90,70,30,.05) 0 ${u(2)},transparent ${u(2)} ${u(5)}),${fill}`;
      case "bands": return "linear-gradient(90deg,#17A398 0 34%,#F2B134 34% 67%,#E4572E 67% 100%)";
      default: return l.fill === "transparent" ? null : fill;
    }
  };
  const frame = () => {
    const corner = u(l.radius), small = u(12);
    const out = [`border-radius:${l.type === "ellipse" ? "50%" : l.shape === "chat-in" ? `${corner} ${corner} ${corner} ${small}` : l.shape === "chat-out" ? `${corner} ${corner} ${small} ${corner}` : corner}`];
    const paint = surface();
    if (paint) out.push(`background:${paint}`);
    const shadows: string[] = [];
    if (l.strokeW) shadows.push(`inset 0 0 0 ${u(l.strokeW)} ${l.stroke}`);
    // A solid offset shadow in the outline's colour (comic panels, stickers).
    if (l.hard) shadows.push(`${u(l.hard)} ${u(l.hard)} 0 ${l.stroke}`);
    if (shadows.length) out.push(`box-shadow:${shadows.join(",")}`);
    if (l.shadow) out.push(`filter:drop-shadow(0 ${u(l.shadow * .4)} ${u(l.shadow)} rgba(0,0,0,.35))`);
    return out;
  };
  const task = input.hitTargets ? layerPreviewTask(l) : "";
  const open = (styles: string[], extra = "") => `<div class="ly" data-layer="${esc(l.id)}"${task ? ` data-preview-task="${task}"` : ""}${extra} style="${[...box, ...styles].join(";")}">`;
  switch (l.type) {
    case "rect": case "ellipse": case "line": {
      const paint = surface() || "transparent";
      // Cut shapes: the cut sits on an inner box so the shadow can follow its outline.
      const cut = l.type === "rect" ? LAYER_CUTS[l.shape] : undefined;
      if (cut) {
        const shadow = [l.hard ? `drop-shadow(${u(l.hard)} ${u(l.hard)} 0 ${l.stroke})` : "", l.shadow ? `drop-shadow(0 ${u(l.shadow * .4)} ${u(l.shadow)} rgba(0,0,0,.35))` : ""].filter(Boolean).join(" ");
        return `${open(shadow ? [`filter:${shadow}`] : [])}<div style="position:absolute;inset:0;clip-path:${cut};background:${paint}"></div></div>`;
      }
      // Speech bubble: the outlined box and a tail at its top left (outline colour, then the fill inside it).
      if (l.type === "rect" && l.shape === "bubble") {
        const w = Math.max(l.strokeW, 2);
        const tail = (size: number, left: number, top: number, colour: string) => `<div style="position:absolute;left:${u(left)};top:${u(top)};width:0;height:0;border-left:${u(size * .5)} solid transparent;border-right:${u(size * .5)} solid transparent;border-bottom:${u(size)} solid ${colour};transform:skewX(-22deg)"></div>`;
        return `${open(frame())}${tail(78, 150, -78 + w * .5, l.stroke)}${tail(56, 150 + 11, -56 + w * 1.4, l.fill === "transparent" ? "#FFFFFF" : l.fill)}</div>`;
      }
      return `${open(frame())}</div>`;
    }
    case "glass": {
      // Tinted pane with a bright rim; light tints get the soft inner glow, dark ones stay flat.
      const [r, g, b] = rgbOf(l.fill);
      const dark = (r * 299 + g * 587 + b * 114) / 255000 < .45;
      const a = (k: number) => +Math.min(1, l.tint * k).toFixed(3);
      const rim = dark
        ? [`inset 0 ${u(2)} 0 rgba(255,255,255,.22)`, `inset 0 0 0 ${u(2)} rgba(255,255,255,.08)`]
        : [`inset 0 ${u(2)} 0 rgba(255,255,255,.62)`, `inset 0 0 0 ${u(2)} rgba(255,255,255,.16)`, `inset 0 ${u(-26)} ${u(46)} ${u(-30)} rgba(255,255,255,.28)`, `inset 0 ${u(40)} ${u(60)} ${u(-50)} rgba(255,255,255,.35)`];
      if (l.shadow) rim.push(`0 ${u(l.shadow * .5)} ${u(l.shadow * 1.1)} ${u(-l.shadow * .4)} rgba(0,0,0,.55)`);
      const styles = [
        `border-radius:${u(l.radius)}`,
        `background:linear-gradient(140deg,rgba(${r},${g},${b},${a(1.3)}) 0%,rgba(${r},${g},${b},${a(.5)}) 42%,rgba(${r},${g},${b},${a(.8)}) 100%)`,
        `box-shadow:${rim.join(",")}`,
      ];
      // In a Reel's top capture there is nothing behind the pane to blur: ffmpeg blurs the video there.
      if (l.blur > 0 && input.part !== "over") styles.push(`backdrop-filter:blur(${u(l.blur)}) saturate(190%)`, `-webkit-backdrop-filter:blur(${u(l.blur)}) saturate(190%)`);
      return `${open(styles)}</div>`;
    }
    case "backdrop": {
      // Stills: the main photo as a blurred wallpaper (drawn larger, so the blur has no soft edge).
      const src = input.images.primary;
      const fx = num(input.content.cropX, l.fx, 0, 100), fy = num(input.content.cropY, l.fy, 0, 100);
      const inner = src
        ? `<img src="${esc(src)}" alt="" style="position:absolute;left:-12%;top:-12%;width:124%;height:124%;object-fit:cover;object-position:${fx}% ${fy}%;filter:blur(${u(l.blur)}) brightness(${+(1 - l.dim).toFixed(3)}) saturate(160%)">`
        : "";
      return `${open([`background:${l.fill === "transparent" ? "#1B1B1F" : l.fill}`, "overflow:hidden"])}${inner}</div>`;
    }
    case "video":
      // In a still (builder, image outputs) the video box shows the main photo, or a marked box.
      if (!input.images.primary) return `${open([...frame(), "overflow:hidden", "display:grid", "place-items:center"])}<span style="font:700 ${u(Math.max(28, Math.min(l.w, l.h) * .08))} Inter,Arial,sans-serif;color:rgba(255,255,255,.7);letter-spacing:.08em">VIDEO</span></div>`;
      return layerHtml({ ...l, type: "image", media: "image", shape: "" }, input, brand, slots);
    case "image": {
      const primary = l.media === "image";
      const src = primary ? input.images.primary : l.media === "tertiaryImage" ? input.images.tertiary : input.images.secondary;
      // The editor's focus point (cropX/cropY) wins over the layer's own.
      const fx = num(input.content[MEDIA_CROP[l.media][0]], l.fx, 0, 100);
      const fy = num(input.content[MEDIA_CROP[l.media][1]], l.fy, 0, 100);
      // Bingkai foto: the picture cut to a shape. A cut has no corners, outline or shadow (the cut would eat them).
      const cut = LAYER_CUTS[l.shape];
      const styles = cut ? [...frame().filter((s) => s.startsWith("background")), "overflow:hidden", `clip-path:${cut}`] : [...frame(), "overflow:hidden"];
      const attrs = slideSlotAttrs(slots, l.media, MEDIA_BINDINGS[l.media], !src, { optional: !primary });
      const inner = src
        ? `<img src="${esc(src)}" alt="" style="object-fit:${l.fit};object-position:${fx}% ${fy}%">${l.strokeW && !cut ? `<div style="position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 ${u(l.strokeW)} ${l.stroke}"></div>` : ""}`
        : imageSlotPlaceholder(slots.on, "inset:0", l.w * l.h > 250000 ? "lg" : "md");
      return `${open(styles.filter((s) => !(src && s.startsWith("box-shadow"))), attrs)}${inner}</div>`;
    }
    case "text": {
      const text = layerText(l, input.content, brand);
      const strong = Math.min(900, l.weight + 200);
      const tx = `justify-content:${l.valign === "center" ? "center" : l.valign === "bottom" ? "flex-end" : "flex-start"};padding:${u(l.pad)}`;
      const chroma = l.pattern === "chroma" ? `;text-shadow:${u(4).replace(/^0/, "")} 0 0 rgba(255,40,80,.75),-${u(4).replace(/^0/, "")} 0 0 rgba(40,220,255,.75)` : "";
      const type = `font-family:${fontStack(l.font)};font-size:${u(l.size)};font-weight:${l.weight};color:${l.color};text-align:${l.align};line-height:${l.lh};letter-spacing:${u(l.ls)}${l.upper ? ";text-transform:uppercase" : ""}${chroma}`;
      // The marker: a band of colour behind emphasised words, like a highlighter.
      const marker = l.mark !== "transparent" ? `;background:linear-gradient(transparent 14%,${l.mark} 14%,${l.mark} 90%,transparent 90%);padding:0 ${u(8)}` : "";
      const html = formatEditorialText(text).replace(/<strong>/g, `<strong style="font-weight:${strong};color:${l.emph}${marker}">`);
      const fit = l.autoFit ? ` data-fit="${Math.max(12, Math.round(l.size * .4))}"` : "";
      return `${open(frame())}<div class="tx" style="${tx}"><div${fit} style="${type}">${html}</div></div></div>`;
    }
    case "badge": {
      const labels = categoryLabels(String(input.content.badge ?? ""), "");
      const chip = `height:100%;padding:0 ${u(l.padX)};background:${l.fill === "transparent" ? "none" : l.fill};color:${l.color};border-radius:${u(l.radius)};font:${l.weight} ${u(l.size)} ${fontStack(l.font)}${l.upper ? ";text-transform:uppercase" : ""}`;
      return `${open([])}<div class="chips" style="gap:${u(l.gap)};justify-content:${flex(l.align)}">${labels.map((label) => `<span style="${chip}">${esc(label)}</span>`).join("")}</div></div>`;
    }
    case "logo": {
      const logos = brandLogos({ brand, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, l.variant);
      return `${open([])}<div class="logos" style="gap:${u(Math.round(l.h * .3))};justify-content:${flex(l.align)}">${logos.map((logo) => `<img src="${esc(logo.src)}" alt="${esc(logo.alt)}">`).join("")}</div></div>`;
    }
    case "picture": {
      // Gambar tetap: the design's own picture. The shadow follows what is drawn (a sticker's outline, a cut).
      const cut = LAYER_CUTS[l.shape];
      const styles = [`border-radius:${u(l.radius)}`];
      if (l.shadow) styles.push(`filter:drop-shadow(0 ${u(l.shadow * .4)} ${u(l.shadow)} rgba(0,0,0,.35))`);
      const inner = l.src ? `<img src="${esc(designImageUrl(l.src, input.fontOrigin))}" alt="" style="object-fit:${l.fit};object-position:${l.fx}% ${l.fy}%${cut ? `;clip-path:${cut}` : ""}">` : "";
      return `${open(styles)}${inner}</div>`;
    }
    case "icon":
      return `${open(l.shadow ? [`filter:drop-shadow(0 ${u(l.shadow * .4)} ${u(l.shadow)} rgba(0,0,0,.35))`] : [])}${layerIconSvg(l.icon, l.color, l.fill === "transparent" ? "none" : l.fill, +(l.weight / 200).toFixed(2))}</div>`;
    case "footer": {
      const inner = input.footerUrl
        ? `<img src="${esc(input.footerUrl)}" alt="">`
        : brandSocialFooterHtml(brand, { fontSize: u(l.size), color: l.color, justify: flex(l.align) });
      return `${open([])}<div class="foot" style="justify-content:${flex(l.align)};color:${l.color}">${inner}</div></div>`;
    }
  }
}

/** Posted to the parent frame (the builder) after fitting: shown sizes and overflowing layers. */
export const LAYERS_FIT_MESSAGE = "ngomten:layers-fit";
// Auto-fit texts shrink until they fit their box (down to data-fit px); the renderers wait for
// layoutReady because <main> carries data-adaptive-frame.
// The builder hears which texts still spill over and at what size each one ended up.
const FIT_SCRIPT = `<script>(async()=>{const sizes={},over=[];try{await document.fonts.ready;const main=document.querySelector("main");const k=(main&&main.clientWidth||1080)/1080;for(const el of document.querySelectorAll(".tx>div")){const box=el.parentElement,cs=getComputedStyle(box);const room=box.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom);let size=parseFloat(getComputedStyle(el).fontSize);if(el.dataset.fit){const min=Number(el.dataset.fit)*k;for(let i=0;i<80&&el.offsetHeight>room+.5&&size>min;i++){size=Math.max(min,size-Math.max(.5,size*.03));el.style.fontSize=size+"px"}}const id=box.closest("[data-layer]")?.dataset.layer;if(id){sizes[id]=Math.round(size/k);if(el.offsetHeight>room+1)over.push(id)}}}catch(e){console.warn("Layer fit failed",e)}finally{document.body.dataset.layoutReady="true";try{if(parent!==window)parent.postMessage({type:${JSON.stringify("ngomten:layers-fit")},sizes,over},"*")}catch{}}})();</script>`;
