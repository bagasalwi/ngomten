import {
  imageDesignForTemplate,
  renderEditorialHtml,
  renderFullImageHtml,
  renderMokulturNewsNewHtml,
  renderMokulturFactCardHtml,
} from "@mokusocial/template-engine";
import type { ClientRenderManifest, ClientRenderProgress, ClientRenderSlide, ClientRenderSource } from "@mokusocial/shared";

export type RenderProgressHandler = (progress: ClientRenderProgress) => void;

function sourceUrl(reference: unknown, sources: ClientRenderSource[]): string | undefined {
  if (!reference) return undefined;
  const value = String(reference);
  return sources.find((source) => source.id === value)?.url || (value.startsWith("/") || value.startsWith("http") ? value : undefined);
}

function slideHtml(manifest: ClientRenderManifest, slide: ClientRenderSlide): string {
  const content = slide.content || {};
  const design = imageDesignForTemplate(manifest.templateId || "") || "classic";
  const style = { ...(manifest.config || {}), ...(manifest.config?.editorialStyle as Record<string, unknown> || {}), ...(slide.styleOverrides || {}), ...((slide.styleOverrides?.editorialStyle as Record<string, unknown>) || {}) };
  const imageUrl = sourceUrl(content.image, manifest.sources);
  const secondaryImageUrl = sourceUrl(content.secondaryImage, manifest.sources);
  const tertiaryImageUrl = sourceUrl(content.tertiaryImage, manifest.sources);
  if (slide.templateSlideType === "fullImage") {
    return renderFullImageHtml({
      imageUrl,
      cropX: Number(content.cropX),
      cropY: Number(content.cropY),
      headline: String(content.headline || ""),
      source: String(content.source || ""),
      overlay: content.overlay,
    });
  }
  if (design === "fact-card") {
    return renderMokulturFactCardHtml({
      highlight: String(content.badge || ""),
      headline: String(content.title || content.heading || ""),
      facts: String(content.facts || ""),
      source: String(content.source || ""),
      imageUrl,
      cropX: Number(content.cropX),
      cropY: Number(content.cropY),
      logoUrl: manifest.logoUrl,
      footerUrl: manifest.footerUrl,
      style,
    });
  }
  if (design === "news-new") {
    return renderMokulturNewsNewHtml({
      highlight: String(content.badge || ""),
      headline: String(content.title || content.heading || ""),
      summary: String(content.subtitle || content.body || ""),
      source: String(content.source || ""),
      images: [
        { url: imageUrl || "", cropX: Number(content.cropX), cropY: Number(content.cropY) },
        { url: secondaryImageUrl || "", cropX: Number(content.secondaryCropX), cropY: Number(content.secondaryCropY) },
        { url: tertiaryImageUrl || "", cropX: Number(content.tertiaryCropX), cropY: Number(content.tertiaryCropY) },
      ],
      logoUrl: manifest.logoUrl,
      footerUrl: manifest.footerUrl,
      style,
    });
  }
  return renderEditorialHtml({
    design,
    imageUrl,
    secondaryImageUrl,
    headline: String(content.title || content.heading || ""),
    category: String(content.badge || ""),
    summary: String(content.subtitle || content.body || ""),
    source: String(content.source || ""),
    logoUrl: manifest.logoUrl,
    footerUrl: manifest.footerUrl,
    cropX: Number(content.cropX),
    cropY: Number(content.cropY),
    secondaryCropX: Number(content.secondaryCropX),
    secondaryCropY: Number(content.secondaryCropY),
    style,
  });
}

async function waitForFrame(frame: HTMLIFrameElement): Promise<void> {
  if (frame.dataset.loaded === "true" || frame.contentDocument?.readyState === "complete") {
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
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

async function htmlToPng(html: string, width: number, height: number): Promise<Blob> {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = `position:fixed;left:-100000px;top:0;width:${width}px;height:${height}px;border:0;visibility:hidden`;
  frame.srcdoc = html;
  frame.addEventListener("load", () => { frame.dataset.loaded = "true"; }, { once: true });
  document.body.appendChild(frame);
  try {
    await waitForFrame(frame);
    const sourceDocument = frame.contentDocument!;
    const styles = Array.from(sourceDocument.querySelectorAll("style")).map((style) => style.textContent || "").join("\n");
    const body = sourceDocument.body.innerHTML;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xhtml="http://www.w3.org/1999/xhtml" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px;overflow:hidden"><style>${styles}</style>${body}</div></foreignObject></svg>`;
    const image = new Image();
    image.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.drawImage(image, 0, 0, width, height);
    URL.revokeObjectURL(image.src);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("PNG export failed")), "image/png"));
  } finally {
    frame.remove();
  }
}

export async function renderClientCarousel(manifest: ClientRenderManifest, onProgress: RenderProgressHandler): Promise<Blob[]> {
  if (manifest.type !== "carousel") throw new Error("Client image renderer received a non-carousel manifest");
  const output: Blob[] = [];
  onProgress({ phase: "preparing", completed: 0, total: manifest.slides.length, message: "Preparing local renderer" });
  for (let index = 0; index < manifest.slides.length; index += 1) {
    const slide = manifest.slides[index];
    onProgress({ phase: "rendering", completed: index, total: manifest.slides.length, message: `Rendering slide ${index + 1} of ${manifest.slides.length}` });
    const blob = await htmlToPng(slideHtml(manifest, slide), manifest.width, manifest.height);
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
  const category = String(config.category || config.badge || "MOKULTUR");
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
