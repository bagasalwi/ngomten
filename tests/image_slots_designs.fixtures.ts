import { IMAGE_DESIGNS, getBuiltInTemplateDefaults, mergeSlideStyle, type ImageSlideInput } from "../packages/template-engine/src";
import { normalizeBrand } from "../packages/template-engine/src/brand";

/**
 * Render inputs for every image design and slide type (image_slots_designs.test.ts): each case is
 * a renderImageSlideHtml input as the server renderer, the client export and the worker build them
 * (no imageSlots flag). Their hashes were recorded at 676e1f3, before the designs had image slots.
 */
export interface DesignCase { name: string; input: ImageSlideInput }

const brand = normalizeBrand({ name: "Mokultur", instagram: "@mokultur", watermark: "MOKULTUR", tagline: "POP CULTURE", category: "Kultur" } as any, "Mokultur");
const assets = { logoUrl: "/api/storage/branding/ws/logo.png", logoAltUrl: "/api/storage/branding/ws/logo-alt.png", footerUrl: "/api/storage/branding/ws/footer.png", brand, fontOrigin: "http://127.0.0.1:3005" };
const copy = { badge: "Anime, Film", title: "Judul **berita** yang cukup panjang untuk dua baris", subtitle: "Ringkasan singkat berita ini.", heading: "Dinamika narasi", body: "Penjelasan isi halaman.", quote: "Kutipan yang membekas.", note: "Perfect Blue (1997)", cta: "Simpan dan bagikan.", handle: "@mokultur", source: "© Studio / Sumber", facts: "Judul: Edge\nStudio: MAPPA\nTayang: Netflix", author: "Bagas", bylinePrefix: "Oleh", cropX: 40, cropY: 60, secondaryCropX: 30, secondaryCropY: 70, tertiaryCropX: 55, tertiaryCropY: 45 };
const img = { primary: "/api/storage/ast/one.jpg", secondary: "/api/storage/ast/two.jpg", tertiary: "/api/storage/ast/three.jpg" };

export function designCases(): DesignCase[] {
  const cases: DesignCase[] = [];
  const designs = [...new Map(IMAGE_DESIGNS.filter((d) => d.design !== "ranking-list").map((d) => [d.id, d])).values()];
  for (const definition of designs) {
    const config = getBuiltInTemplateDefaults(definition.id) as Record<string, any>;
    const style = mergeSlideStyle(config, {});
    const types = definition.allowedModes.includes("carousel") ? ["cover", "textImage", "quote", "closing", "fullImage"] : ["cover"];
    for (const slideType of types) {
      const content = slideType === "fullImage" ? { image: "x", headline: "Judul overlay", source: "© Sumber", cropX: 20, cropY: 80, overlay: "headline-credit" } : copy;
      cases.push({ name: `${definition.id}/${slideType}/full`, input: { design: definition.design, slideType, content, images: img, style, ...assets } });
      cases.push({ name: `${definition.id}/${slideType}/empty`, input: { design: definition.design, slideType, content: {}, images: {}, style: {} } });
    }
    // Only the primary image; a custom footer with and without its upload; the classic white variants.
    cases.push({ name: `${definition.id}/cover/primary-only`, input: { design: definition.design, slideType: "cover", content: copy, images: { primary: img.primary }, style, ...assets } });
    cases.push({ name: `${definition.id}/cover/custom-footer`, input: { design: definition.design, slideType: "cover", content: copy, images: img, style: { ...style, footerType: "custom", customFooterUrl: "/api/storage/branding/ws/custom-footer.png" }, ...assets } });
    cases.push({ name: `${definition.id}/cover/custom-footer-empty`, input: { design: definition.design, slideType: "cover", content: copy, images: img, style: { ...style, footerType: "custom" }, ...assets } });
    cases.push({ name: `${definition.id}/cover/resolved-footer`, input: { design: definition.design, slideType: "cover", content: copy, images: img, style: { ...style, footerType: "custom", customFooterUrl: "/api/storage/branding/ws/custom-footer.png" }, customFooterUrl: "data:image/png;base64,AAAA", ...assets } });
  }
  for (const variantId of ["headline-first", "photo-focus", "editorial-summary"]) {
    cases.push({ name: `classic/variant/${variantId}`, input: { design: "classic", slideType: "cover", content: copy, images: img, style: { variantId }, ...assets } });
  }
  // News New: every mix of the three sources (gaps included).
  for (const mask of [0, 1, 2, 3, 4, 5, 6, 7]) {
    const images = { primary: mask & 1 ? img.primary : undefined, secondary: mask & 2 ? img.secondary : undefined, tertiary: mask & 4 ? img.tertiary : undefined };
    cases.push({ name: `news-new/mask-${mask}`, input: { design: "news-new", slideType: "cover", content: copy, images, style: { logoVisible: true }, ...assets } });
  }
  // Spotlight without its inset; single image with the logo on top and a second logo.
  cases.push({ name: "spotlight/no-inset", input: { design: "spotlight", slideType: "cover", content: copy, images: { primary: img.primary }, style: {}, ...assets } });
  cases.push({ name: "single-image/top-logos", input: { design: "single-image", slideType: "cover", content: copy, images: img, style: { logoPlacement: "top", logoVariant: "both" }, ...assets } });
  return cases;
}
