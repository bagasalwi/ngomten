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
  brandRenderAssets,
  isCleanReel,
  isHighlight,
  isMusicLayout,
  isMusicLyrics,
  isReelsCard,
  isReelsDesign,
  renderReelsCardHtml,
  resolveReelsCard,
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
    const parts: Part[] = Array.from(doc.querySelectorAll<HTMLElement>("[data-preview-task]")).map((el) => {
      const r = el.getBoundingClientRect();
      return { task: el.dataset.previewTask || "", x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) };
    }).filter((part) => part.w > 0 && part.h > 0);
    window.NgomtenApp?.onParts?.(JSON.stringify({ frame: placed, parts }));
  };
  (doc.fonts?.ready ?? Promise.resolve()).then(send, send);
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
