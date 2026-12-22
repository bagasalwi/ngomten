import { isExtraBinding, brandEditorialInput, isExtraPageType, isPopCultureReel, linkEmbeddedFonts, renderEditorialHtml, renderImageSlideHtml, type EditorialInput, type ImageDesign } from "@ngomten/template-engine";

/**
 * The document an editorial preview shows for a slide: EditorialPreview (the live frame) and the
 * page thumbnails draw the same one. `brand` is the active workspace's unless the input carries
 * its own; `imageSlots` marks the image slots for the editor's main preview only.
 */
export function previewDocumentHtml(input: EditorialInput, brand: Parameters<typeof brandEditorialInput>[0], options: { imageSlots?: boolean } = {}): string {
  const brandInput = brandEditorialInput(input.brand ?? brand);
  const logoUrl = input.logoUrl ?? brandInput.logoUrl;
  const logoAltUrl = input.logoAltUrl ?? brandInput.logoAltUrl;
  const footerUrl = input.footerUrl ?? brandInput.footerUrl;
  const imageSlots = Boolean(options.imageSlots);
  if (isPopCultureReel(input.design)) return linkEmbeddedFonts(renderEditorialHtml({ ...input, brand: brandInput.brand, logoUrl, footerUrl }));
  if (input.design === "ranking-list") {
    // Ranking List: the whole slide content, with a still and a title logo per row.
    return linkEmbeddedFonts(renderImageSlideHtml({
      design: "ranking-list", content: input.content || {}, images: { rows: input.rowImageUrls, rowLogos: input.rowLogoUrls },
      logoUrl, logoAltUrl, footerUrl, brand: brandInput.brand, style: input.style || {}, imageSlots,
    }));
  }
  return linkEmbeddedFonts(renderImageSlideHtml({
    design: input.design as ImageDesign, slideType: input.slideType,
    // Tweet: the slide's own fields (account, avatar, counts) under the copy the editor passes.
    content: { ...(input.design === "tweet-card" ? input.content : {}), title: input.headline, heading: input.headline, headline: input.headline, quote: input.headline, cta: input.headline, subtitle: input.summary, body: input.summary, note: input.summary, handle: input.summary, badge: input.category, facts: input.facts, source: input.source, author: input.author, bylinePrefix: input.bylinePrefix, overlay: input.overlay, layerPage: input.layerPage, mediaLayout: input.mediaLayout, circlePosition: input.circlePosition, nkPhoto: input.nkPhoto, pageLayout: input.pageLayout, cropX: input.cropX, cropY: input.cropY, secondaryCropX: input.secondaryCropX, secondaryCropY: input.secondaryCropY, tertiaryCropX: input.tertiaryCropX, tertiaryCropY: input.tertiaryCropY, quaternaryCropX: input.quaternaryCropX, quaternaryCropY: input.quaternaryCropY,
      // The clean, Bincang, Cahaya and Arcade designs (and the Stiker kit's extra pages) read their own fields
      // (Sorotan's handle, Angka event's numbers…): the slide's content wins.
      ...(input.design === "clean" || input.design === "bincang" || input.design === "cahaya" || input.design === "arcade" || (input.design === "stiker" && isExtraPageType(input.slideType)) ? input.content : {}),
      // Builder designs: the texts of the design's own (Teks tambahan), nothing else from the raw content.
      ...(input.design === "layers" ? Object.fromEntries(Object.entries(input.content || {}).filter(([key]) => isExtraBinding(key))) : {}) },
    images: { primary: input.imageUrl, secondary: input.secondaryImageUrl, tertiary: input.tertiaryImageUrl, quaternary: input.quaternaryImageUrl },
    logoUrl, logoAltUrl, footerUrl, brand: brandInput.brand, style: input.style || {},
    // The slide's image, inset, sources and custom footer: `slides.<slideId>.<key>`.
    imageSlots, slideId: input.slideId, slideNumber: input.slideNumber, slideCount: input.slideCount, itemNumber: input.itemNumber, itemCount: input.itemCount, panorama: input.panorama,
  }));
}
