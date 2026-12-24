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
  CLEAN_FIELD_LABELS,
  cleanLayoutFor,
  STIKER_FIELD_LABELS,
  stikerLayoutFor,
  cardLeft,
  CLASSIC_WHITE_OFFSET_LIMIT,
  classicWhiteMediaOffsetX,
  classicWhiteMediaPatch,
  brandRenderAssets,
  isCleanReel,
  isPhotoReel,
  isHighlight,
  isMusicLayout,
  isMusicLyrics,
  isReelsCard,
  isReelsDesign,
  reelsCardRange,
  reelsCardShown,
  reelsInsertShown,
  reelsInserts,
  reelsLogoShown,
  REELS_INSERT_FADE,
  REELS_INSERT_SLIDE,
  renderReelsCardHtml,
  videoTrimRange,
  resolveReelsCard,
  REELS_CARD_FIELDS,
  type WorkspaceBrand,
} from "@ngomten/template-engine";
import { editorialInputFor } from "../editorial-input";
import { previewDocumentHtml } from "../preview-document";
import { TASK_SELECTORS } from "../preview-task-selectors";
import { cropKeys } from "../picker-images";
import { pageLookForNewPage } from "../page-look";
import { SLIDE_LAYOUTS } from "../slide-layouts";
import { applyClipTiming, reelsTimelineClips, type TimelineClip } from "../reels-timeline";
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
  /** A page of an image output (carousel or single image) instead of a reel: drawn by the web preview's own functions. */
  page?: PagePayload;
}

/** One page of an image output (GET /api/app/editor gives the pieces). */
export interface PagePayload {
  /** The template's image design (imageDesignForTemplate): classic, clean, stiker… */
  design: string;
  width: number;
  height: number;
  slide: { id: string; templateSlideType: string; content: Record<string, any>; styleOverrides?: Record<string, any> | null };
  slideNumber: number;
  slideCount: number;
  /** The content's images ({ id, storageKey }), for the page's asset ids. */
  assets: Array<{ id: string; storageKey: string }>;
}

/** Where the media sits under the overlay, in design pixels; "full" covers the whole frame. */
export type MediaBox = { left: number; top: number; width: number; height: number; radius?: number } | "full";

export interface PreviewResult {
  width: number;
  height: number;
  html: string;
  /** Null for an image page (no video or picture under a design). */
  media: MediaBox | null;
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
  if (special(isMusicLyrics) || special(isMusicLayout) || special(isHighlight) || special(isCleanReel) || special(isReelsDesign) || special(isPhotoReel)) return false;
  if (templateId.startsWith("tmpl_layers")) return false;
  // Everything else is a flat news layout (Classic White and the others), as in render.ts.
  return true;
}

/** The design's HTML and where the media goes, as render.ts composes it. */
export function render(payload: PreviewPayload): PreviewResult | null {
  const { templateId, brand } = payload;
  const config = payload.config || {};
  if (payload.page) {
    // An image page: the editor's own preview document, its image slots marked (data-slot).
    const page = payload.page;
    const input = { ...editorialInputFor(page.design as never, page.slide, { config }, page.assets), slideNumber: page.slideNumber, slideCount: page.slideCount };
    return { width: page.width, height: page.height, html: previewDocumentHtml(input, brand, { imageSlots: true }), media: null, background: "#FFFFFF" };
  }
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
  current = p;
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
      const tell = () => {
        keepInRange(video);
        applyTime(video.currentTime);
        window.NgomtenApp?.onTime?.(video.currentTime, Number.isFinite(video.duration) ? video.duration : 0, !video.paused);
      };
      for (const event of ["loadedmetadata", "timeupdate", "play", "pause", "ended"]) video.addEventListener(event, tell);
    }
    stage.prepend(mediaEl);
  }
  if (!media) {
    mediaEl?.remove();
    mediaEl = null;
    mediaPart = null;
  }
  if (mediaEl && media) {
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
  frame.style.width = `${width}px`;
  frame.style.height = `${height}px`;
  const placed = { left: (window.innerWidth - width * scale) / 2, top: (window.innerHeight - height * scale) / 2, scale, width, height };
  frame.onload = () => { reportParts(frame!, placed); applyTime(currentTime(), true); };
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
    if (current?.page) parts.push(...pageParts(doc));
    nudged.clear();
    reported = parts.filter((part) => part.w > 0 && part.h > 0);
    window.NgomtenApp?.onParts?.(JSON.stringify({ frame: placed, parts: reported }));
  };
  (doc.fonts?.ready ?? Promise.resolve()).then(send, send);
}

/**
 * An image page's parts: its image slots (`slot:image`, `slot:secondaryImage`… from data-slot) and
 * its texts, logo and footer by the designs' class names, as the web editor finds them.
 */
function pageParts(doc: Document): Part[] {
  const box = (el: Element, task: string): Part => {
    const r = el.getBoundingClientRect();
    return { task, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
  };
  const parts: Part[] = [];
  doc.querySelectorAll<HTMLElement>("[data-slot]").forEach((el) => {
    const key = (el.dataset.slot || "").split(".").pop() || "";
    if (key && key !== "footer") parts.push(box(el, `slot:${key}`));
  });
  const seen = new Set<Element>();
  for (const [selector, task] of TASK_SELECTORS) {
    if (task === "media" || selector.startsWith("#")) continue;
    doc.querySelectorAll(selector).forEach((el) => {
      if (el.closest("[data-slot]") || seen.has(el)) return;
      // The outermost element of a part (a headline's spans are the headline).
      for (let up = el.parentElement; up; up = up.parentElement) if (seen.has(up)) return;
      seen.add(el);
      parts.push(box(el, task));
    });
  }
  return parts;
}

let reported: Part[] = [];
/** The last payload shown: timing (visibility by time, the kept part) follows its config. */
let current: PreviewPayload | null = null;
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

const isCard = (p: PreviewPayload) => isReelsCard(p.templateId) || isReelsCard(p.config?.layoutStyle);
const mediaVideo = () => document.querySelector<HTMLVideoElement>("video[data-media]");
const currentTime = () => mediaVideo()?.currentTime ?? 0;
const sourceLength = () => { const d = mediaVideo()?.duration; return d && Number.isFinite(d) ? Math.min(d, 180) : 0; };

/** Potong video: the kept part of the video (the whole video when nothing is cut). */
function keptRange(p: PreviewPayload, total: number): { start: number; end: number } | null {
  if (!total) return null;
  return isCard(p) ? reelsCardRange(p.config as never, total) : videoTrimRange(p.config, total);
}

/** Playback stays inside the kept part, looping at its end (as the web editor plays it). */
function keepInRange(video: HTMLVideoElement): void {
  const range = current ? keptRange(current, sourceLength()) : null;
  if (!range) return;
  if (video.currentTime < range.start - 0.05) video.currentTime = range.start;
  else if (video.currentTime >= range.end - 0.02) {
    video.currentTime = range.start;
    if (!video.paused && range.end >= sourceLength() - 0.05) void video.play().catch(() => undefined);
  }
}

/** The Reels Card's card, logo and inserts shown in their time windows at `time` (video seconds). */
function applyTime(time: number, still = false): void {
  if (!current || !isCard(current)) return;
  const doc = document.querySelector<HTMLIFrameElement>("#stage iframe")?.contentDocument;
  if (!doc) return;
  const config = current.config as never;
  const card = resolveReelsCard(config, current.brand);
  const end = keptRange(current, sourceLength())?.end ?? Infinity;
  const animate = !still && !(mediaVideo()?.paused ?? true);
  const cardEl = doc.getElementById("reels-card");
  if (cardEl) cardEl.style.visibility = reelsCardShown(config, time, end) ? "visible" : "hidden";
  const logo = doc.getElementById("reels-logo");
  if (logo) {
    const shown = reelsLogoShown(config, time, end);
    if (card.logoFade) {
      logo.style.transition = animate ? `opacity ${REELS_INSERT_FADE}s linear` : "none";
      logo.style.visibility = "visible";
      logo.style.opacity = shown ? "1" : "0";
    } else {
      logo.style.transition = "none";
      logo.style.opacity = "1";
      logo.style.visibility = shown ? "visible" : "hidden";
    }
  }
  for (const insert of reelsInserts(card)) {
    const el = doc.getElementById(`reels-insert-${insert.id}`);
    if (!el) continue;
    const shown = reelsInsertShown(insert, time, end);
    el.style.transform = insert.slide && !shown ? `translateY(${REELS_INSERT_SLIDE}px)` : "";
    if (insert.fade || insert.slide) {
      el.style.transition = animate ? `opacity ${REELS_INSERT_FADE}s linear, transform ${REELS_INSERT_FADE}s ease-out` : "none";
      el.style.visibility = "visible";
      el.style.opacity = shown ? "1" : "0";
    } else {
      el.style.transition = "none";
      el.style.opacity = "1";
      el.style.visibility = shown ? "visible" : "hidden";
    }
  }
}

/**
 * The timeline of a design for the app: its timed clips (Reels Card: card, logo, Sisipan gambar;
 * Classic White has none) and the kept part of the video over `sourceDuration` seconds. JSON:
 * `{ clips: [{ id, kind, label, start, end, openEnd, thumb? }], range: { start, end } | null, trim: boolean }`.
 */
export function timeline(payload: PreviewPayload | string, sourceDuration: number): string {
  const p: PreviewPayload = typeof payload === "string" ? JSON.parse(payload) : payload;
  if (!supports(p.templateId, p.config || {})) return JSON.stringify({ clips: [], range: null, trim: false });
  const total = Math.min(Math.max(0, sourceDuration || 0), 180);
  const video = p.mediaType !== "image" && !!p.mediaUrl;
  const range = video ? keptRange(p, total) : null;
  let clips: TimelineClip[] = [];
  if (isCard(p)) {
    const card = resolveReelsCard(p.config as never, p.brand);
    const length = video ? (range?.end ?? total) : card.mediaDuration;
    const images = p.insertImages || {};
    clips = reelsTimelineClips(p.config as never, length).map((clip) => {
      const insert = clip.kind === "insert" ? reelsInserts(card).find((item) => item.id === clip.id) : null;
      return insert && images[insert.assetId] ? { ...clip, thumb: images[insert.assetId] } : clip;
    });
  }
  return JSON.stringify({ clips, range: range ? { start: range.start, end: range.end } : null, trim: video });
}

/** The config values a clip's new timing writes (the card's or the logo's seconds, or the inserts). JSON. */
export function timingPatch(payload: PreviewPayload | string, clipId: string, start: number, duration: number | null): string {
  const p: PreviewPayload = typeof payload === "string" ? JSON.parse(payload) : payload;
  if (!isCard(p)) return "{}";
  const next = applyClipTiming(p.config as never, clipId, { start, duration }) as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  for (const key of ["cardStartSeconds", "cardDurationSeconds", "logoStartSeconds", "logoDurationSeconds", "inserts"]) {
    if (JSON.stringify(next[key]) !== JSON.stringify((p.config || {})[key])) patch[key] = next[key];
  }
  return JSON.stringify(patch);
}

/**
 * An image page's photo dragged inside its slot: the focus point (cropX / cropY for `image`,
 * secondaryCropX… for the others, 0–100, object-position) that keeps the picture under the finger.
 * Values are the slot's when the drag started (the page's content) plus the move.
 */
function cropAfter(slotKey: string, dx: number, dy: number): Record<string, number> | null {
  const page = current?.page;
  const doc = document.querySelector<HTMLIFrameElement>("#stage iframe")?.contentDocument;
  if (!page || !doc) return null;
  const slot = Array.from(doc.querySelectorAll<HTMLElement>("[data-slot]")).find((el) => (el.dataset.slot || "").split(".").pop() === slotKey);
  const img = slot?.querySelector("img");
  if (!slot || !img || !img.naturalWidth || !img.naturalHeight) return null;
  const keys = cropKeys(slotKey);
  const at = (key: string) => { const v = Number(page.slide.content?.[key]); return Number.isFinite(v) ? v : 50; };
  const box = img.getBoundingClientRect();
  // object-fit: cover — the picture overflows the box on one axis; a percent moves that overflow.
  const scale = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight);
  const overX = img.naturalWidth * scale - box.width, overY = img.naturalHeight * scale - box.height;
  const move = (value: number, d: number, over: number) => (over > 1 ? Math.round(Math.max(0, Math.min(100, value - (d / over) * 100))) : value);
  return { [keys.x]: move(at(keys.x), dx, overX), [keys.y]: move(at(keys.y), dy, overY) };
}

/** While a photo is dragged in its slot: show the new focus without drawing the page again. */
export function cropNudge(slotKey: string, dx: number, dy: number): void {
  const next = cropAfter(slotKey, dx, dy);
  const doc = document.querySelector<HTMLIFrameElement>("#stage iframe")?.contentDocument;
  const slot = doc && Array.from(doc.querySelectorAll<HTMLElement>("[data-slot]")).find((el) => (el.dataset.slot || "").split(".").pop() === slotKey);
  const img = slot?.querySelector("img");
  if (!next || !img) return;
  const keys = cropKeys(slotKey);
  img.style.objectPosition = `${next[keys.x]}% ${next[keys.y]}%`;
}

/** The page content values a finished photo drag saves (JSON, "{}" when nothing moves). */
export function cropPatch(slotKey: string, dx: number, dy: number): string {
  return JSON.stringify((dx || dy) ? cropAfter(slotKey, dx, dy) ?? {} : {});
}

/** One text field of an image page (the app's Teks panel for pages). */
export interface PageField { key: string; label: string; multiline?: boolean; bold?: boolean; placeholder?: string }

/**
 * The text fields of a page type, with the names the web editor gives them (CarouselEditor.svelte):
 * the Stiker kit and the clean pair (Kutipan + Gambar, Judul Foto) name the cover's own fields.
 */
export function pageFields(templateId: string, design: string, slideType: string): PageField[] {
  const own = design === "stiker" ? STIKER_FIELD_LABELS[stikerLayoutFor(templateId) as keyof typeof STIKER_FIELD_LABELS]
    : design === "clean" ? CLEAN_FIELD_LABELS[cleanLayoutFor(templateId) as keyof typeof CLEAN_FIELD_LABELS] : undefined;
  const stiker = design === "stiker";
  const badge: PageField = { key: "badge", label: "Kategori" };
  const source: PageField = { key: "source", label: "Sumber" };
  switch (slideType) {
    case "cover": {
      const list: PageField[] = [];
      if (!own || own.badge) list.push({ key: "badge", label: own?.badge || "Kategori", placeholder: (own as { badgePlaceholder?: string } | undefined)?.badgePlaceholder });
      list.push({ key: "title", label: own?.title || "Judul", multiline: true, bold: true });
      if (!own || own.subtitle) list.push({ key: "subtitle", label: own?.subtitle || "Subjudul", multiline: true, placeholder: (own as { subtitlePlaceholder?: string } | undefined)?.subtitlePlaceholder });
      if (!own || own.source) list.push({ key: "source", label: own?.source || "Sumber", placeholder: (own as { sourcePlaceholder?: string } | undefined)?.sourcePlaceholder });
      return list;
    }
    case "textImage": return [badge, { key: "heading", label: stiker ? "Nama item atau poin" : "Judul halaman", multiline: true, bold: true }, { key: "body", label: "Isi", multiline: true }, source];
    case "fullImage": return [{ key: "headline", label: "Judul overlay", multiline: true, bold: true }, source];
    case "quote": return [{ key: "quote", label: "Kutipan", multiline: true, bold: true }, ...(stiker ? [] : [{ key: "author", label: "Nama" }]), { key: "note", label: "Keterangan" }];
    case "closing": return [{ key: "cta", label: stiker ? "Judul penutup" : "Ajakan", multiline: true, bold: true }, { key: "handle", label: "Akun" }];
    case "textPhotos": return [badge, { key: "heading", label: "Teks di atas gambar", multiline: true, bold: true }, source];
    case "eventRecap": return [badge, { key: "heading", label: "Judul (opsional)", multiline: true, bold: true }, source];
    case "eventMoment": return [{ key: "momentLabel", label: "Label (jam atau tempat)" }, { key: "heading", label: "Cerita momen", multiline: true, bold: true }, source];
    case "eventCover": return [badge, { key: "heading", label: "Nama event", multiline: true, bold: true }, { key: "eventDate", label: "Tanggal" }, { key: "eventPlace", label: "Lokasi" }, source];
    case "eventStats": return [badge, { key: "heading", label: "Judul", multiline: true, bold: true }, { key: "body", label: "Keterangan", multiline: true }, source];
    case "eventSpotlight": return [badge, { key: "heading", label: "Nama", multiline: true, bold: true }, { key: "body", label: "Keterangan", multiline: true }, { key: "handle", label: "Akun" }];
    case "eventRundown": return [badge, { key: "heading", label: "Judul", multiline: true, bold: true }, { key: "body", label: "Jadwal (satu baris per jam)", multiline: true }];
    case "product": return [badge, { key: "heading", label: "Nama produk", multiline: true, bold: true }, { key: "body", label: "Deskripsi", multiline: true }, { key: "productInfo", label: "Harga atau info" }, source];
    case "photos": return [source];
    case "imageCaption": return [{ key: "heading", label: "Judul (opsional)", multiline: true, bold: true }, { key: "body", label: "Keterangan", multiline: true }, source];
    case "textOnly": return [badge, { key: "heading", label: "Judul halaman", multiline: true, bold: true }, { key: "body", label: "Isi", multiline: true }, source];
    case "twoImage": case "grid4": return [badge, { key: "heading", label: "Judul halaman", multiline: true, bold: true }, source];
    default: return [{ key: "heading", label: "Judul", multiline: true, bold: true }, source];
  }
}

/** The page style a page added after one with [styleOverrides] starts with (JSON; "null" for the template's look). */
export function newPageLook(design: string, styleOverrides: Record<string, any> | null): string {
  const look = pageLookForNewPage(design, styleOverrides);
  return JSON.stringify(look && Object.keys(look).length ? look : null);
}

/** A new page's content for "Tambah halaman" (the web gallery's seed: the open page's photo and badge carry over). JSON. */
export function pageSeed(type: string, from: Record<string, any> | null): string {
  const layout = SLIDE_LAYOUTS.find((item) => item.type === type);
  return JSON.stringify(layout ? layout.seed(from || {}) : {});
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
