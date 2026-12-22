import { familyPage, imageDesignForTemplate, mergeSlideStyle, normalizeBrand, pageContext, rankingCanvasSize, rankingContentIssue, renderImageSlideHtml } from "@ngomten/template-engine";
import type { ClientRenderManifest, ClientRenderProgress, ClientRenderSlide, ClientRenderSource } from "@ngomten/shared";

export type RenderProgressHandler = (progress: ClientRenderProgress) => void;

function sourceUrl(reference: unknown, sources: ClientRenderSource[]): string | undefined {
  if (!reference) return undefined;
  const value = String(reference);
  return sources.find((source) => source.id === value)?.url || (value.startsWith("/") || value.startsWith("http") ? value : undefined);
}

function slideHtml(manifest: ClientRenderManifest, slide: ClientRenderSlide, index = 0): string {
  const design = imageDesignForTemplate(manifest.templateId || "") || "classic";
  const style = mergeSlideStyle(manifest.config as Record<string, any>, slide.styleOverrides as Record<string, any>);
  const { content, ...pagePlace } = pageContext(design, manifest.slides, index, style);
  // Ranking List: a still and an optional title logo per row (content images or branding uploads).
  const rows: any[] = Array.isArray(content.rows) ? content.rows : [];
  return renderImageSlideHtml({
    design,
    slideType: slide.templateSlideType,
    content,
    images: {
      primary: sourceUrl(content.image, manifest.sources),
      secondary: sourceUrl(content.secondaryImage, manifest.sources),
      tertiary: sourceUrl(content.tertiaryImage, manifest.sources),
      quaternary: sourceUrl(content.quaternaryImage, manifest.sources),
      rows: rows.map((row) => sourceUrl(row?.image, manifest.sources)),
      rowLogos: rows.map((row) => row?.titleMode === "logo" ? sourceUrl(row?.titleLogo, manifest.sources) : undefined),
    },
    logoUrl: manifest.logoUrl,
    logoAltUrl: manifest.logoAltUrl,
    footerUrl: manifest.footerUrl,
    // Handles and texts of the output's workspace brand (the manifest carries its name too).
    brand: normalizeBrand(manifest.brand, manifest.brand?.name),
    style,
    slideNumber: index + 1,
    slideCount: manifest.slides.length,
    ...pagePlace,
  });
}

async function waitForFrame(frame: HTMLIFrameElement): Promise<void> {
  if (frame.dataset.loaded === "true") {
    // srcdoc can finish before the caller attaches the load listener.
  } else {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("Preview layout timed out")), 15000);
      frame.addEventListener("load", () => { window.clearTimeout(timeout); resolve(); }, { once: true });
  });
  }
  const document = frame.contentDocument;
  if (!document) throw new Error("Preview document unavailable");
  await document.fonts.ready;
  await Promise.all(Array.from(document.images).map((image) => image.decode().catch(() => undefined)));
  const layoutStarted = performance.now();
  // Documents that fit their texts with a script (adaptive frames, Bincang) say when they are done.
  while ((document.querySelector('[data-adaptive-frame], [data-design="bincang"], [data-design="stiker"], [data-design="clean"]') && document.body.dataset.layoutReady !== "true") || document.body.dataset.highlightReady === "false") {
    if (performance.now() - layoutStarted > 15000) throw new Error("Preview layout timed out");
    await new Promise((resolve) => window.setTimeout(resolve, 16));
  }
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

/** Font files fetched once per page load: the SVG image of the export cannot load URLs. */
const fontDataUris = new Map<string, Promise<string>>();
function fontDataUri(url: string): Promise<string> {
  let uri = fontDataUris.get(url);
  if (!uri) {
    uri = fetch(url).then(async (response) => {
      if (!response.ok) throw new Error("Font untuk ekspor tidak dapat dimuat.");
      const bytes = new Uint8Array(await response.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return `data:font/woff2;base64,${btoa(binary)}`;
    });
    uri.catch(() => fontDataUris.delete(url));
    fontDataUris.set(url, uri);
  }
  return uri;
}

/** Documents load their faces by URL (/fonts-cors/google/, /fonts-cors/embedded/); the export gets the same rules with the files inlined. */
async function inlineFonts(css: string): Promise<string> {
  const pattern = /url\(([^)'"]*\/fonts-cors\/[^)'"]+)\)/g;
  const urls = [...new Set(Array.from(css.matchAll(pattern), (match) => match[1]))];
  const uris = await Promise.all(urls.map(fontDataUri));
  return urls.reduce((text, url, index) => text.split(`url(${url})`).join(`url(${uris[index]})`), css);
}

/** A document drawn into a canvas at `scale` of its size (1 = the export; small for thumbnails). */
export async function htmlToCanvas(html: string, width: number, height: number, scale = 1): Promise<HTMLCanvasElement> {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;height:${height}px;border:0;visibility:hidden`;
  frame.srcdoc = html;
  frame.addEventListener("load", () => { frame.dataset.loaded = "true"; }, { once: true });
  document.body.appendChild(frame);
  try {
    await waitForFrame(frame);
    const sourceDocument = frame.contentDocument!;
    // Ranking List lists the texts that do not fit even at their smallest size; the server refuses them too.
    if (sourceDocument.body.dataset.overflow) throw new Error(sourceDocument.body.dataset.overflow);
    const styles = await inlineFonts(Array.from(sourceDocument.querySelectorAll("style")).map((style) => style.textContent || "").join("\n").replace(/@import\s+[^;]+;/g, ""));
    const body = sourceDocument.body.cloneNode(true) as HTMLElement;
    // Only <body> is exported: custom properties a layout script set on <html> (Bincang's text
    // scale --k) move onto it, or the export draws the texts at full size again.
    const rootStyle = sourceDocument.documentElement.style.cssText;
    if (rootStyle) body.style.cssText = `${rootStyle};${body.style.cssText}`;
    body.querySelectorAll("script").forEach((script) => script.remove());
    // SVG image documents cannot fetch external images. Embed every source and logo.
    await Promise.all(Array.from(body.querySelectorAll("img")).map(async (image) => {
      if (!image.src || image.src.startsWith("data:")) return;
      const response = await fetch(image.src);
      if (!response.ok) throw new Error("Gambar untuk ekspor tidak dapat dimuat.");
      const blob = await response.blob();
      image.src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Gambar untuk ekspor tidak dapat dibaca."));
        reader.readAsDataURL(blob);
      });
      image.removeAttribute("srcset");
    }));
    body.style.width = `${width}px`;
    body.style.height = `${height}px`;
    const style = sourceDocument.createElement("style");
    style.textContent = styles;
    body.prepend(style);
    // XMLSerializer closes void tags and escapes text correctly for SVG/XHTML.
    // Retain the body element: template container units depend on its CSS rules.
    const markup = new XMLSerializer().serializeToString(body);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`;
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    frame.remove();
  }
}

async function htmlToPng(html: string, width: number, height: number): Promise<Blob> {
  const canvas = await htmlToCanvas(html, width, height);
  return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("PNG export failed")), "image/png"));
}

export async function renderClientCarousel(manifest: ClientRenderManifest, onProgress: RenderProgressHandler): Promise<Blob[]> {
  if (manifest.type !== "carousel") throw new Error("Client image renderer received a non-carousel manifest");
  const output: Blob[] = [];
  onProgress({ phase: "preparing", completed: 0, total: manifest.slides.length, message: "Preparing local renderer" });
  for (let index = 0; index < manifest.slides.length; index += 1) {
    const slide = manifest.slides[index];
    onProgress({ phase: "rendering", completed: index, total: manifest.slides.length, message: `Rendering slide ${index + 1} of ${manifest.slides.length}` });
    const style = mergeSlideStyle(manifest.config as Record<string, any>, slide.styleOverrides as Record<string, any>);
    const ranking = imageDesignForTemplate(manifest.templateId || "") === "ranking-list";
    const issue = ranking ? rankingContentIssue(slide.content || {}, style) : null;
    if (issue) throw new Error(issue);
    const pageIssue = familyPage(imageDesignForTemplate(manifest.templateId || ""), slide.templateSlideType, style)?.issue(slide.content);
    if (pageIssue) throw new Error(`Slide ${index + 1}: ${pageIssue}`);
    // The ranking canvas (4:5 or 9:16) is the page's own; the manifest carries the same size.
    const size = ranking ? rankingCanvasSize(style) : { width: manifest.width, height: manifest.height };
    const blob = await htmlToPng(slideHtml(manifest, slide, index), size.width, size.height);
    if (blob.size > manifest.limits.maxArtifactBytes) throw new Error("Rendered slide exceeds the upload limit");
    output.push(blob);
    onProgress({ phase: "rendering", completed: index + 1, total: manifest.slides.length });
  }
  return output;
}

function wrapCanvasText(context: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && context.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function drawVideoFrame(context: CanvasRenderingContext2D, video: HTMLVideoElement, manifest: ClientRenderManifest): void {
  const width = manifest.width;
  const height = manifest.height;
  context.fillStyle = "#0d0f14";
  context.fillRect(0, 0, width, height);
  const mediaHeight = Math.round(height * 0.58);
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
    const scale = Math.max(width / video.videoWidth, mediaHeight / video.videoHeight);
    const drawWidth = video.videoWidth * scale;
    const drawHeight = video.videoHeight * scale;
    context.drawImage(video, (width - drawWidth) / 2, (mediaHeight - drawHeight) / 2, drawWidth, drawHeight);
  }
  const config = manifest.config || {};
  const category = String(config.category || config.badge || manifest.brand?.watermark || "");
  const headline = String(config.headline || config.title || "");
  const source = String(config.source || "");
  context.fillStyle = "#f7f0df";
  context.font = "600 30px Arial, sans-serif";
  context.fillText(category.slice(0, 42), 72, mediaHeight + 82);
  context.font = "800 66px Arial, sans-serif";
  const lines = wrapCanvasText(context, headline, width - 144).slice(0, 5);
  lines.forEach((line, index) => context.fillText(line, 72, mediaHeight + 170 + index * 78));
  context.fillStyle = "#b8b2a5";
  context.font = "400 26px Arial, sans-serif";
  context.fillText(source.slice(0, 80), 72, height - 72);
}

export async function renderClientVideo(manifest: ClientRenderManifest, onProgress: RenderProgressHandler): Promise<Blob> {
  if (manifest.type !== "video") throw new Error("Client video renderer received a non-video manifest");
  if (!HTMLCanvasElement.prototype.captureStream || typeof MediaRecorder === "undefined") throw new Error("Browser tidak mendukung client video rendering");
  const source = manifest.sources.find((item) => item.type === "video" || item.mimeType.startsWith("video/"));
  const video = document.createElement("video");
  video.crossOrigin = "anonymous";
  video.playsInline = true;
  video.muted = true;
  if (source) {
    video.src = source.url;
    await new Promise<void>((resolve, reject) => {
      video.addEventListener("loadedmetadata", () => resolve(), { once: true });
      video.addEventListener("error", () => reject(new Error("Video source could not be decoded")), { once: true });
      video.load();
    });
  }
  const canvas = document.createElement("canvas");
  canvas.width = manifest.width;
  canvas.height = manifest.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  const duration = Math.min(Number(manifest.duration || video.duration || 5), manifest.limits.maxVideoDurationSeconds);
  const stream = canvas.captureStream(manifest.frameRate || 30);
  const captureVideoStream = (video as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream;
  if (typeof captureVideoStream === "function") {
    captureVideoStream.call(video).getAudioTracks().forEach((track) => stream.addTrack(track));
  }
  const mimeType = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm"]
    .find((candidate) => MediaRecorder.isTypeSupported(candidate));
  if (!mimeType) throw new Error("Browser tidak memiliki encoder video yang kompatibel");
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  onProgress({ phase: "rendering", completed: 0, total: 100, message: "Rendering video on this device" });
  const startedAt = performance.now();
  let animationFrame = 0;
  const draw = () => {
    drawVideoFrame(context, video, manifest);
    const progress = Math.min(99, Math.round(((performance.now() - startedAt) / 1000 / duration) * 100));
    onProgress({ phase: "rendering", completed: progress, total: 100 });
    if (recorder.state === "recording") animationFrame = requestAnimationFrame(draw);
  };
  recorder.start(1000);
  if (source) await video.play();
  draw();
  await new Promise<void>((resolve) => window.setTimeout(resolve, duration * 1000));
  cancelAnimationFrame(animationFrame);
  const blobPromise = new Promise<Blob>((resolve) => {
    recorder.addEventListener("stop", () => resolve(new Blob(chunks, { type: mimeType })), { once: true });
  });
  if (recorder.state === "recording") recorder.stop();
  const blob = await blobPromise;
  video.pause();
  stream.getTracks().forEach((track) => track.stop());
  if (blob.size > manifest.limits.maxArtifactBytes) throw new Error("Rendered video exceeds the upload limit");
  onProgress({ phase: "rendering", completed: 100, total: 100 });
  return blob;
}
