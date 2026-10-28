import { encodings, fitSize, imagePlan, keepEncoded, renamed, type Encoding } from "./plan";

/**
 * Shrinks a photo in the browser before it is sent (plan.ts decides): at most MAX_IMAGE_EDGE px
 * on the long side, upright (EXIF orientation applied), WebP (JPEG where the browser cannot write
 * WebP; JPEG for social photos), kept only when smaller. GIF, SVG and anything the browser cannot
 * decode go as they are; HEIC becomes WebP/JPEG where the browser can read it (Safari).
 */
export async function prepareImage(file: File, options: { social?: boolean } = {}): Promise<File> {
  const plan = imagePlan(file);
  if (plan === "keep" || typeof createImageBitmap !== "function") return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file;
  }
  let canvas: HTMLCanvasElement | OffscreenCanvas | null = null;
  try {
    const size = fitSize(bitmap.width, bitmap.height);
    canvas = makeCanvas(size.width, size.height);
    const context = canvas.getContext("2d", { willReadFrequently: false }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!context) return file;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    const alpha = /png|webp/i.test(file.type) && hasTransparency(context, size.width, size.height);
    for (const encoding of encodings({ alpha, social: options.social })) {
      const blob = await encode(canvas, encoding);
      // Browsers that cannot write a type quietly write PNG instead: try the next one.
      if (!blob || blob.type !== encoding.type) continue;
      if (!keepEncoded(plan, file.size, blob.size)) return file;
      return new File([blob], renamed(file.name, blob.type), { type: blob.type, lastModified: file.lastModified });
    }
    return file;
  } catch {
    return file;
  } finally {
    bitmap.close();
    if (canvas) canvas.width = canvas.height = 0;
  }
}

function makeCanvas(width: number, height: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas === "function") return new OffscreenCanvas(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function encode(canvas: HTMLCanvasElement | OffscreenCanvas, encoding: Encoding): Promise<Blob | null> {
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type: encoding.type, quality: encoding.quality }).catch(() => null);
  return new Promise((resolve) => canvas.toBlob(resolve, encoding.type, encoding.quality));
}

/** Any pixel not fully opaque (read in bands of rows, so a large image needs little memory). */
function hasTransparency(context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, width: number, height: number): boolean {
  const band = Math.max(1, Math.min(height, Math.floor(4_000_000 / Math.max(1, width))));
  for (let top = 0; top < height; top += band) {
    const rows = Math.min(band, height - top);
    const { data } = context.getImageData(0, top, width, rows);
    for (let index = 3; index < data.length; index += 4) if (data[index] < 255) return true;
  }
  return false;
}
