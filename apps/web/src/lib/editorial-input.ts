import { slideEditorialCopy, type EditorialInput } from "@mokusocial/template-engine";

/** Resolve a slide image reference (asset id or URL) to a URL the preview can load. */
export function slideImageUrl(value: unknown, assets: any[]): string {
  if (!value) return "";
  const reference = String(value);
  if (reference.startsWith("http") || reference.startsWith("/")) return reference;
  const asset = assets.find((item: any) => item.id === reference);
  return asset ? `/api/storage/${asset.storageKey}` : "";
}

/** Slide + output → preview input. Shared by the full editor and easy mode so both previews match. */
export function editorialInputFor(design: EditorialInput["design"], slide: any, output: any, assets: any[]): EditorialInput {
  const c = slide.content || {};
  return {
    design, slideType: slide.templateSlideType,
    ...slideEditorialCopy(slide.templateSlideType, c),
    category: c.badge,
    source: c.source, facts: c.facts, imageUrl: slideImageUrl(c.image, assets),
    author: c.showByline === false ? "" : c.author, bylinePrefix: c.bylinePrefix,
    secondaryImageUrl: slideImageUrl(c.secondaryImage, assets),
    tertiaryImageUrl: slideImageUrl(c.tertiaryImage, assets),
    cropX: c.cropX, cropY: c.cropY,
    secondaryCropX: c.secondaryCropX, secondaryCropY: c.secondaryCropY,
    tertiaryCropX: c.tertiaryCropX, tertiaryCropY: c.tertiaryCropY,
    style: { ...output?.config, ...output?.config?.editorialStyle, ...slide.styleOverrides, ...slide.styleOverrides?.editorialStyle },
    overlay: c.overlay,
  };
}
