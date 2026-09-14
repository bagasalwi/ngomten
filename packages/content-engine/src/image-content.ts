import { createHash } from "node:crypto";
import { buildSourceKey } from "./index";

export type ImageMode = "single" | "carousel";
export type ImageVariant = "classic" | "headline-first" | "photo-focus" | "editorial-summary";

export interface ImageDraftIntent {
  imageTemplateId?: string;
  imageMode: ImageMode;
  variantId: ImageVariant;
  sourceAssetIds: string[];
}

export function buildImageSourceKey(files: Uint8Array[]): string {
  if (files.length === 0 || files.some((file) => !file.byteLength)) throw new Error("At least one image is required");
  if (files.length === 1) return buildSourceKey({ sourceType: "upload", uploadBytes: files[0] });
  const digests = files.map((file) => createHash("sha256").update(file).digest("hex"));
  return `upload-batch:sha256:${createHash("sha256").update(JSON.stringify(digests)).digest("hex")}`;
}

export function validateImageDraftIntent(intent: Partial<ImageDraftIntent>): string | null {
  if (intent.imageTemplateId && !["tmpl_mokultur_white_images", "tmpl_mokultur_spotlight_images"].includes(intent.imageTemplateId)) return "Template gambar tidak valid.";
  if (intent.imageMode !== "single" && intent.imageMode !== "carousel") return "Image mode tidak valid.";
  if (!["classic", "headline-first", "photo-focus", "editorial-summary"].includes(intent.variantId || "")) return "Variasi Classic White tidak valid.";
  if (!Array.isArray(intent.sourceAssetIds) || intent.sourceAssetIds.length === 0) return "Minimal satu gambar diperlukan.";
  if (intent.imageMode === "single" && intent.sourceAssetIds.length !== 1) return "Mode gambar tunggal hanya menerima satu gambar.";
  return null;
}

export function isSupportedImageBytes(bytes: Uint8Array): boolean {
  const png = bytes.length >= 8 && bytes.slice(0, 8).every((value, index) => value === [137, 80, 78, 71, 13, 10, 26, 10][index]);
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const webp = bytes.length >= 12 && new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP";
  return png || jpeg || webp;
}
