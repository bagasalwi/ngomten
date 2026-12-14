/**
 * The Android app's design preview (native editor, docs/android-editor-native.md): bundled for the
 * browser into /app/preview-kit.<hash>.js by scripts/build-preview-kit.ts and run in the app's
 * WebView. It draws a design with the same functions the server renders with, so the phone's
 * preview is the render: the overlay HTML of a layout on top of the content's video.
 *
 * The app calls `NgomtenPreview.show(payload)` with the output's template and config, the workspace
 * brand and the media URL (GET /api/app/editor/<outputId> gives all of it); the kit reports where
 * each tappable part sits (`data-preview-task`) through `window.NgomtenApp.onParts(json)`:
 * `{ frame: { left, top, scale, width, height }, parts: [{ task, x, y, w, h }] }`.
 */
import {
  brandAssets,
  cardLeft,
  CLASSIC_WHITE_OFFSET_LIMIT,
  classicWhiteMediaOffsetX,
  classicWhiteMediaPatch,
  brandRenderAssets,
  isCleanReel,
  isHighlight,
  isMusicLayout,
  isMusicLyrics,
  isReelsCard,
  isReelsDesign,
  renderReelsCardHtml,
  resolveReelsCard,
  REELS_CARD_FIELDS,
  type WorkspaceBrand,
} from "@ngomten/template-engine";
import { generateNewsOverlayHtml, newsOverlayOptions, resolveNewsRender } from "@ngomten/video-renderer/src/news-overlay";

export interface PreviewPayload {
  templateId: string;
  config: Record<string, any>;
  outputName?: string | null;
  brand: WorkspaceBrand;
  /** The content's playable video (or picture), absolute or relative to the server. */
  mediaUrl?: string | null;
  mediaType?: "video" | "image" | null;
  /** Images of the Reels Card's inserts by asset id. */
  insertImages?: Record<string, string>;
  /** Seconds into the video to show. */
  time?: number;
}

/** Where the media sits under the overlay, in design pixels; "full" covers the whole frame. */
export type MediaBox = { left: number; top: number; width: number; height: number; radius?: number } | "full";

export interface PreviewResult {
  width: number;
  height: number;
  html: string;
  media: MediaBox;
  /** The base under media and overlay, as render.ts lays it (Classic White on white, the other flat layouts on #0D0F14). */
  background: string;
}

/** One control of the native editor's panels: a config key, its kind and range (as REELS_CARD_FIELDS). */
export interface EditorField {
  key: string;
  label: string;
  group: string;
  type: "number" | "color" | "select" | "checkbox";
  default: string | number | boolean;
  min?: number;
  max?: number;
  step?: number;
  options?: string[];
  optionLabels?: string[];
}

/** What a drag on a part changes: config keys in design pixels (invertY: the key grows upwards), and what moves meanwhile. */
export interface DragRule { x: string; y: string; invertY?: boolean; selector: string }

const LOGO_OPTIONS = { options: ["dual", "mokultur", "ngobrolin", "none"], optionLabels: ["Keduanya", "Logo utama", "Logo kedua", "Tanpa logo"] };
const FOOTER_OPTIONS = { options: ["official-socials", "logo-single", "none"], optionLabels: ["Media sosial resmi", "Logo utama", "Tanpa footer"] };

/** Classic White's controls, as its web editor (CanvaEditor) has them. */
const CLASSIC_WHITE_FIELDS: EditorField[] = [
  { key: "headlineSize", label: "Ukuran judul", group: "Judul", type: "number", default: 64, min: 36, max: 110, step: 1 },
  { key: "headlineLineHeight", label: "Tinggi baris", group: "Judul", type: "number", default: 1.14, min: 0.85, max: 1.6, step: 0.02 },
  { key: "headlineLetterSpacing", label: "Jarak huruf", group: "Judul", type: "number", default: -0.8, min: -3, max: 4, step: 0.1 },
  { key: "headlineColor", label: "Warna judul", group: "Judul", type: "color", default: "#000000" },
  { key: "showCategory", label: "Tampilkan badge", group: "Badge", type: "checkbox", default: true },
  { key: "categoryBg", label: "Warna badge", group: "Badge", type: "color", default: "#F1FF32" },
  { key: "categoryColor", label: "Warna teks badge", group: "Badge", type: "color", default: "#000000" },
  { key: "badgeScale", label: "Ukuran badge", group: "Badge", type: "number", default: 1, min: 0.35, max: 1.5, step: 0.05 },
  { key: "sourceScale", label: "Ukuran kredit", group: "Kredit", type: "number", default: 1, min: 0.6, max: 1.6, step: 0.05 },
  { key: "logoType", label: "Pilihan logo", group: "Logo", type: "select", default: "dual", ...LOGO_OPTIONS },
  { key: "logoPosition", label: "Posisi logo", group: "Logo", type: "select", default: "center", options: ["left", "center", "right"], optionLabels: ["Kiri", "Tengah", "Kanan"] },
  { key: "logoScale", label: "Ukuran logo", group: "Logo", type: "number", default: 1, min: 0.4, max: 1.6, step: 0.05 },
  { key: "footerType", label: "Isi footer", group: "Footer", type: "select", default: "official-socials", ...FOOTER_OPTIONS },
  { key: "mediaScale", label: "Ukuran video", group: "Media", type: "number", default: 1.5, min: 0.5, max: 1.5, step: 0.05 },
  { key: "mediaFit", label: "Isi bingkai", group: "Media", type: "select", default: "cover", options: ["cover", "contain"], optionLabels: ["Isi", "Pas"] },
  { key: "aspectRatio", label: "Ukuran", group: "Ukuran", type: "select", default: "9:16", options: ["9:16", "4:5"], optionLabels: ["9:16 Reels", "4:5 Feed"] },
];

/** The panels' controls of a template (empty when the native editor does not draw it). */
export function fieldsFor(templateId: string, config: Record<string, any> = {}): EditorField[] {
  if (!supports(templateId, config)) return [];
  if (isReelsCard(templateId) || isReelsCard(config.layoutStyle)) {
    return REELS_CARD_FIELDS.map(({ key, label, group, type, default: def, min, max, step, options, optionLabels }) => ({ key, label, group, type, default: def, min, max, step, options, optionLabels }));
  }
  return CLASSIC_WHITE_FIELDS;
}

/** Drags on the canvas: Classic White's parts each have offsets; the Reels Card moves as a card, its logo on its own. */
export function dragRules(templateId: string, config: Record<string, any> = {}): Record<string, DragRule> {
  if (!supports(templateId, config)) return {};
  if (isReelsCard(templateId) || isReelsCard(config.layoutStyle)) {
    const card: DragRule = { x: "cardX", y: "cardBottom", invertY: true, selector: "#reels-card" };
    return { kartu: card, judul: card, kategori: card, sumber: card, footer: card, teks: card, logo: { x: "logoX", y: "logoTop", selector: "#reels-logo" } };
  }
  if ((resolveNewsRender(config, null, templateId).layoutStyle) !== "classic-white") return {};
  const part = (task: string, prefix: string): DragRule => ({ x: `${prefix}OffsetX`, y: `${prefix}OffsetY`, selector: `[data-preview-task="${task}"]` });
  return {
    logo: part("logo", "logo"), kategori: part("kategori", "badge"), judul: part("judul", "headline"), sumber: part("sumber", "source"), footer: part("footer", "footer"),
    media: { x: "mediaOffsetX", y: "mediaOffsetY", selector: "[data-media]" },
  };
}

/** Templates the native editor draws (others stay in the web editor for now). */
export function supports(templateId: string, config: Record<string, any> = {}): boolean {
  const layout = config.layoutStyle;
  const special = (test: (id: string) => boolean) => test(templateId) || (typeof layout === "string" && test(layout));
  if (special(isReelsCard)) return true;
  // The renderer's other own layouts (music, highlight, Kutipan + Gambar, Reels designs, builder designs).
  if (special(isMusicLyrics) || special(isMusicLayout) || special(isHighlight) || special(isCleanReel) || special(isReelsDesign)) return false;
  if (templateId.startsWith("tmpl_layers")) return false;
  // Everything else is a flat news layout (Classic White and the others), as in render.ts.
  return true;
}

/** The design's HTML and where the media goes, as render.ts composes it. */
export function render(payload: PreviewPayload): PreviewResult | null {
  const { templateId, brand } = payload;
  const config = payload.config || {};
  if (!supports(templateId, config)) return null;
  if (isReelsCard(templateId) || isReelsCard(config.layoutStyle)) {
    const card = resolveReelsCard(config, brand);
    const html = renderReelsCardHtml(card, "all", { ...brandRenderAssets(brand), insertImages: payload.insertImages || {} }, { hitTargets: true });
    return { width: 1080, height: 1920, html, media: "full", background: "#000000" };
  }
  const r = resolveNewsRender(config, payload.outputName, templateId, brand);
  const html = generateNewsOverlayHtml({ ...newsOverlayOptions(r, "", "", brandAssets(brand)), hitTargets: true });
  return {
    width: r.width,
    height: r.height,
    background: r.layoutStyle === "classic-white" ? "#FFFFFF" : "#0D0F14",
    html,
    media: { left: Math.round((r.width - r.targetW) / 2 + (r.mediaOffsetX || 0)), top: r.videoTop, width: r.targetW, height: r.targetH },
  };
}

interface Part { task: string; x: number; y: number; w: number; h: number }

declare global {
  interface Window { NgomtenApp?: { onParts?: (json: string) => void; onError?: (message: string) => void; onTime?: (current: number, duration: number, playing: boolean) => void } }
}

/**
 * Draws the preview into #stage, scaled to fit the window: the media (video or picture) at its box,
 * the overlay in a transparent iframe above it. Reports the parts' boxes in design pixels.
 */
export function show(payload: PreviewPayload | string): void {
  const p: PreviewPayload = typeof payload === "string" ? JSON.parse(payload) : payload;
  const stage = document.getElementById("stage") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "stage" }));
  let result: PreviewResult | null;
  try {
    result = render(p);
  } catch (error) {
    window.NgomtenApp?.onError?.(error instanceof Error ? error.message : String(error));
    return;
  }
  if (!result) {
    window.NgomtenApp?.onError?.("unsupported");
    return;
  }
  const { width, height, html, media, background } = result;
  const scale = Math.min(window.innerWidth / width, window.innerHeight / height);
  stage.setAttribute("style", `position:absolute;left:${(window.innerWidth - width * scale) / 2}px;top:${(window.innerHeight - height * scale) / 2}px;width:${width}px;height:${height}px;transform:scale(${scale});transform-origin:0 0;overflow:hidden;background:${background}`);

  // Keep the media element between updates (no reload, no flicker while typing).
  let mediaEl = stage.querySelector<HTMLVideoElement | HTMLImageElement>("[data-media]");
  const wantVideo = p.mediaType !== "image";
  if (p.mediaUrl && (!mediaEl || mediaEl.getAttribute("src") !== p.mediaUrl || (mediaEl.tagName === "VIDEO") !== wantVideo)) {
    mediaEl?.remove();
    mediaEl = document.createElement(wantVideo ? "video" : "img");
    mediaEl.setAttribute("data-media", "");
    mediaEl.setAttribute("src", p.mediaUrl);
    if (mediaEl instanceof HTMLVideoElement) {
      mediaEl.muted = true; mediaEl.playsInline = true; mediaEl.preload = "auto";
      // The app's play button and scrubber follow the video.
      const video = mediaEl;
      const tell = () => window.NgomtenApp?.onTime?.(video.currentTime, Number.isFinite(video.duration) ? video.duration : 0, !video.paused);
      for (const event of ["loadedmetadata", "timeupdate", "play", "pause", "ended"]) video.addEventListener(event, tell);
    }
    stage.prepend(mediaEl);
  }
  if (mediaEl) {
    const box = media === "full" ? { left: 0, top: 0, width, height } : media;
    mediaPart = { task: "media", x: box.left, y: box.top, w: box.width, h: box.height };
    mediaEl.setAttribute("style", `position:absolute;left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px;object-fit:cover`);
    if (mediaEl instanceof HTMLVideoElement && typeof p.time === "number" && Math.abs(mediaEl.currentTime - p.time) > 0.05) mediaEl.currentTime = p.time;
  }

  let frame = stage.querySelector<HTMLIFrameElement>("iframe");
  if (!frame) {
    frame = document.createElement("iframe");
    frame.setAttribute("style", `position:absolute;left:0;top:0;width:${width}px;height:${height}px;border:0;background:transparent`);
    frame.setAttribute("allowtransparency", "true");
    stage.appendChild(frame);
  }
  const placed = { left: (window.innerWidth - width * scale) / 2, top: (window.innerHeight - height * scale) / 2, scale, width, height };
  frame.onload = () => reportParts(frame!, placed);
  frame.srcdoc = html;
}

/**
 * The boxes of the overlay's tappable parts (design pixels), once its fonts are in, with where the
 * design sits in the window (CSS pixels) and its scale: { frame, parts }.
 */
function reportParts(frame: HTMLIFrameElement, placed: { left: number; top: number; scale: number; width: number; height: number }): void {
  const doc = frame.contentDocument;
  if (!doc) return;
  const send = () => {
    const box = (el: Element, task: string): Part => {
      const r = el.getBoundingClientRect();
      return { task, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const parts: Part[] = Array.from(doc.querySelectorAll<HTMLElement>("[data-preview-task]")).map((el) => box(el, el.dataset.previewTask || ""));
    // The Reels Card's card and logo have no task of their own: the card (behind its parts) and the logo.
    const card = doc.getElementById("reels-card");
    const logo = doc.getElementById("reels-logo");
    if (card) parts.push(box(card, "kartu"));
    if (logo) parts.push(box(logo, "logo"));
    // The video under the design: drag to move it in its frame (the app prefers the smaller part under a finger).
    if (mediaPart) parts.push(mediaPart);
    nudged.clear();
    reported = parts.filter((part) => part.w > 0 && part.h > 0);
    window.NgomtenApp?.onParts?.(JSON.stringify({ frame: placed, parts: reported }));
  };
  (doc.fonts?.ready ?? Promise.resolve()).then(send, send);
}

let reported: Part[] = [];
let mediaPart: Part | null = null;
const nudged = new Set<HTMLElement>();

/**
 * While a part is dragged: move it (CSS translate, design pixels) without drawing the design again;
 * the app saves the offset when the finger lifts and the next show() draws it there for real.
 */
export function nudge(selector: string, dx: number, dy: number): void {
  // The media element lives in the page, the design's parts in the overlay frame.
  const doc = selector === "[data-media]" ? document : document.querySelector<HTMLIFrameElement>("#stage iframe")?.contentDocument;
  if (!doc) return;
  doc.querySelectorAll<HTMLElement>(selector).forEach((el) => {
    nudged.add(el);
    el.style.translate = `${dx}px ${dy}px`;
  });
}

/**
 * The config values a finished drag saves (design pixels moved, dx/dy), kept inside what the
 * template accepts: the Reels Card stays on the canvas, Classic White's video stays inside the
 * width and moving it leaves the text where it is (as the web editor's classicWhiteMediaPatch).
 * Returns JSON for the app: {"key": number, …}, or "{}" when nothing changes.
 */
export function dragPatch(payload: PreviewPayload | string, task: string, dx: number, dy: number): string {
  const p: PreviewPayload = typeof payload === "string" ? JSON.parse(payload) : payload;
  const config = p.config || {};
  const rule = dragRules(p.templateId, config)[task];
  if (!rule || (!dx && !dy)) return "{}";
  const clamp = (value: number, min: number, max: number) => Math.round(Math.max(min, Math.min(max, value)));
  const at = (key: string, fallback = 0) => (typeof config[key] === "number" && Number.isFinite(config[key]) ? config[key] : fallback);
  if (isReelsCard(p.templateId) || isReelsCard(config.layoutStyle)) {
    const card = resolveReelsCard(config, p.brand);
    const c = card as unknown as Record<string, number>;
    if (rule.x === "cardX") {
      const base = cardLeft({ ...card, cardX: 0 });
      return JSON.stringify({ cardX: clamp(c.cardX + dx, Math.max(-540, -base), Math.min(540, 1080 - card.cardWidth - base)), cardBottom: clamp(c.cardBottom - dy, 0, 1500) });
    }
    return JSON.stringify({ logoX: clamp(c.logoX + dx, -500, 500), logoTop: clamp(c.logoTop + dy, 0, 1700) });
  }
  const limit = CLASSIC_WHITE_OFFSET_LIMIT;
  if (task === "media") {
    const r = resolveNewsRender(config, p.outputName, p.templateId, p.brand);
    const x = classicWhiteMediaOffsetX({ ...config, mediaOffsetX: at("mediaOffsetX") + dx }, r.targetW, r.width);
    return JSON.stringify(classicWhiteMediaPatch(config, { mediaOffsetX: x, mediaOffsetY: clamp(at("mediaOffsetY") + dy, -limit.y, limit.y) }));
  }
  return JSON.stringify({ [rule.x]: clamp(at(rule.x) + dx, -limit.x, limit.x), [rule.y]: clamp(at(rule.y) + dy, -limit.y, limit.y) });
}

/** Jump to a time in seconds (the app's scrubber). */
export function seek(seconds: number): void {
  const video = document.querySelector<HTMLVideoElement>("[data-media]");
  if (video instanceof HTMLVideoElement && Number.isFinite(seconds)) video.currentTime = Math.max(0, seconds);
}

/** Play or pause the video (the app's own controls). */
export function play(on: boolean): void {
  const video = document.querySelector<HTMLVideoElement>("[data-media]");
  if (!(video instanceof HTMLVideoElement)) return;
  if (on) void video.play().catch(() => undefined); else video.pause();
}
