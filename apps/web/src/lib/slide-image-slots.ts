import { parseSlideSlot, type SlideSlotKey } from "@mokusocial/template-engine";
import { uploadBrandingImage, uploadContentAsset } from "./upload";

/**
 * Image slots of the editorial image designs (template-engine image-slots.ts): a slot id is
 * `slides.<slideId>.<key>`. The full editor and easy mode share how a pasted or dropped image is
 * stored:
 *   - image, secondaryImage, tertiaryImage: a content asset, then the slide's content key (the
 *     same write as choosing an image in the panel: crop and focus stay as they are);
 *   - footer: a branding upload (category "footer"), then the slide's style turns to the custom
 *     footer, as "Unggah gambar sendiri" in Media & Gaya does.
 */

/** Where a slide slot points: its slide (the shown one for a bare key) and key, or null. */
export function slideSlotTarget(slot: string, currentSlideId: string | undefined): { slideId: string; key: SlideSlotKey } | null {
  const target = parseSlideSlot(slot);
  const slideId = target?.slideId || currentSlideId;
  return target && slideId ? { slideId, key: target.key } : null;
}

/** Uploads an image into the content's assets (lib/upload); returns the asset. Throws an Indonesian message. */
export async function uploadContentImage(contentId: string, file: File): Promise<any> {
  return (await uploadContentAsset(contentId, file, { failure: "Gagal mengunggah gambar." })).asset;
}

/** Uploads a custom footer image to the workspace branding; returns its /api/storage URL. */
export async function uploadFooterImage(file: File): Promise<string> {
  const { storageKey } = await uploadBrandingImage(file, "footer", { failure: "Gagal mengunggah gambar footer." });
  return `/api/storage/${storageKey}`;
}

/** A slide's style with the uploaded custom footer (top level, and in a nested editorialStyle that sets it). */
export function withCustomFooter(styleOverrides: Record<string, any> | null | undefined, url: string): Record<string, any> {
  const next: Record<string, any> = { ...(styleOverrides || {}), footerType: "custom", customFooterUrl: url };
  const nested = styleOverrides?.editorialStyle;
  if (nested && typeof nested === "object" && ("footerType" in nested || "customFooterUrl" in nested)) next.editorialStyle = { ...nested, footerType: "custom", customFooterUrl: url };
  return next;
}
