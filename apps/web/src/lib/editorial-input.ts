import { slideEditorialCopy, type EditorialInput } from "@ngomten/template-engine";

/** Resolve a slide image reference (asset id or URL) to a URL the preview can load. */
export function slideImageUrl(value: unknown, assets: any[]): string {
  if (!value) return "";
  const reference = String(value);
  if (reference.startsWith("http") || reference.startsWith("/")) return reference;
  const asset = assets.find((item: any) => item.id === reference);
  return asset ? `/api/storage/${asset.storageKey}` : "";
}

/** The ranking list's content and its rows' stills and title logos, as preview URLs. */
export function rankingPreviewInput(content: Record<string, any>, assets: any[]): Pick<EditorialInput, "content" | "rowImageUrls" | "rowLogoUrls"> {
  const rows: any[] = Array.isArray(content.rows) ? content.rows : [];
  return {
    content,
    rowImageUrls: rows.map((row) => slideImageUrl(row?.image, assets)),
    rowLogoUrls: rows.map((row) => row?.titleMode === "logo" ? slideImageUrl(row?.titleLogo, assets) : ""),
  };
}

/** Slide + output → preview input. Shared by the full editor and easy mode so both previews match. */
export function editorialInputFor(design: EditorialInput["design"], slide: any, output: any, assets: any[]): EditorialInput {
  const c = slide.content || {};
  return {
    design, slideType: slide.templateSlideType,
    // Only the main preview marks image slots (EditorialPreview's `slots`); they carry the slide id.
    slideId: slide.id,
    ...slideEditorialCopy(slide.templateSlideType, c),
    category: c.badge,
    source: c.source, facts: c.facts, imageUrl: slideImageUrl(c.image, assets),
    author: c.showByline === false ? "" : c.author, bylinePrefix: c.bylinePrefix,
    secondaryImageUrl: slideImageUrl(c.secondaryImage, assets),
    tertiaryImageUrl: slideImageUrl(c.tertiaryImage, assets),
    quaternaryImageUrl: slideImageUrl(c.quaternaryImage, assets),
    cropX: c.cropX, cropY: c.cropY,
    secondaryCropX: c.secondaryCropX, secondaryCropY: c.secondaryCropY,
    tertiaryCropX: c.tertiaryCropX, tertiaryCropY: c.tertiaryCropY,
    quaternaryCropX: c.quaternaryCropX, quaternaryCropY: c.quaternaryCropY,
    style: { ...output?.config, ...output?.config?.editorialStyle, ...slide.styleOverrides, ...slide.styleOverrides?.editorialStyle },
    overlay: c.overlay, layerPage: c.layerPage,
    mediaLayout: c.mediaLayout, circlePosition: c.circlePosition, nkPhoto: c.nkPhoto, pageLayout: c.pageLayout === true,
    // Ranking List reads the whole content (rows, value options) and one still and logo per row.
    ...(design === "ranking-list" ? rankingPreviewInput(c, assets) : {}),
    // Tweet reads the account and counts (tweet* fields) from the content; the clean, Bincang and
    // Stiker kit designs their pictures' zoom, how a picture page shares its area and their extra
    // pages' fields (Bincang also its page number and extra paragraph, nkNumber / nkExtra).
    // Cahaya and Arcade a page's number or score, extra line and rows (nkNumber, nkExtra, stats).
    // Builder designs read their own texts (Teks tambahan: extra1 … extra8) from the content.
    ...(design === "tweet-card" || design === "clean" || design === "bincang" || design === "stiker" || design === "cahaya" || design === "arcade" || design === "layers" ? { content: c } : {}),
  };
}
