import { renderNewsPosterHtml } from "./news-poster";
import { renderSingleImageHtml } from "./single-image";
import { renderQuoteCardHtml } from "./quote-card";
import { renderTweetCardHtml } from "./tweet-card";
import { BINCANG_LAYOUTS, renderBincangHtml, type BincangLayout } from "./bincang";
import { renderStikerHtml } from "./stiker";
import { renderStikerPageHtml } from "./stiker-pages";
import { renderCleanHtml } from "./clean";
import { renderCahayaHtml } from "./cahaya";
import { cahayaItemNumber, cahayaPanorama, type CahayaPanorama } from "./cahaya-templates";
import { renderArcadeHtml } from "./arcade";
import { arcadeItemNumber } from "./arcade-templates";
import { renderBincangPageHtml } from "./bincang-pages";
import { isExtraPageType } from "./extra-page-types";
import { withOptionalFonts } from "./editorial-style";
import { renderCinemaImageHtml } from "./cinema-images";
import { circlePositionOf, mediaLayoutOf, renderEditorialHtml, renderFullImageHtml } from "./editorial-designs";
import { isClassicPageType, PAGE_LAYOUT_DESIGNS, renderClassicPageHtml } from "./classic-layouts";
import { renderNewsNewHtml } from "./news-new";
import { renderFactCardHtml } from "./fact-card";
import { renderRankingListHtml } from "./ranking-list";
import type { WorkspaceBrand } from "./brand";
import { normalizeLayerDoc, renderLayersHtml } from "./layers";

export type ImageDesign = "classic" | "spotlight" | "news-new" | "fact-card" | "cinema" | "notes" | "news-poster" | "single-image" | "quote-card" | "tweet-card" | "bincang" | "stiker" | "clean" | "cahaya" | "arcade" | "ranking-list" | "layers";

/** Urutan merge style yang dipakai preview, render browser, dan render server. */
export function mergeSlideStyle(
  config?: Record<string, any> | null,
  styleOverrides?: Record<string, any> | null,
): Record<string, any> {
  return {
    ...(config || {}),
    ...(config?.editorialStyle || {}),
    ...(styleOverrides || {}),
    ...(styleOverrides?.editorialStyle || {}),
  };
}

export interface ImageSlideInput {
  design: ImageDesign;
  slideType?: string;
  content: Record<string, any>;
  /** URL gambar yang sudah di-resolve oleh pemanggil (storage URL, route renderer, dsb). */
  images: {
    primary?: string; secondary?: string; tertiary?: string; quaternary?: string;
    /** Ranking list: the still and the title logo of each stored row (content.rows order). */
    rows?: Array<string | undefined>; rowLogos?: Array<string | undefined>;
  };
  /** The workspace brand's main logo (resolved URL or data URI); empty = no logo. */
  logoUrl?: string;
  /** The brand's second logo, for designs with a double-logo option. */
  logoAltUrl?: string;
  footerUrl?: string;
  /**
   * Pre-resolved custom footer (the server renderer passes a data URI, since a
   * relative /api/storage path cannot load inside a captured document).
   */
  customFooterUrl?: string;
  style: Record<string, any>;
  /** The workspace brand: logo names, handles and default texts. Missing = an empty brand. */
  brand?: WorkspaceBrand;
  /** Origin of /fonts-cors/google/ (editorialFontCss); empty = the page's own, renderers pass RENDER_ASSET_ORIGIN. */
  fontOrigin?: string;
  /**
   * Editor preview only: mark the image slots and show placeholders (image-slots.ts), in every
   * design: Ranking List's rows, and each slide's image, inset, sources and custom footer.
   */
  imageSlots?: boolean;
  /** The slide the preview shows: its slots are `slides.<slideId>.<key>` (Ranking List keeps `rows.…`). */
  slideId?: string;
  /** 1-based position of the slide and the output's slide count (carousel numbers, "2/5"). */
  slideNumber?: number;
  slideCount?: number;
  /** Cahaya and Arcade: what a page takes from its carousel (pageContext). */
  itemNumber?: number;
  itemCount?: number;
  panorama?: CahayaPanorama;
}

export interface PageContext { content: Record<string, any>; itemNumber?: number; itemCount?: number; panorama?: CahayaPanorama }
/**
 * What a slide takes from the pages around it, for every renderer (preview, server, browser export):
 * its number among the content pages, how many there are and, in a Panorama, the photo it shares with
 * the page beside it. Other designs get the slide's own content back.
 */
export function pageContext(
  design: string | undefined, slides: ReadonlyArray<{ templateSlideType?: string | null; content?: any; styleOverrides?: any }>, index: number, style?: Record<string, any> | null,
): PageContext {
  const content = slides[index]?.content || {};
  if (design !== "cahaya" && design !== "arcade") return { content };
  const itemCount = slides.filter((slide) => slide.templateSlideType === "textImage").length;
  if (design === "arcade") return { content, itemNumber: arcadeItemNumber(slides, index), itemCount };
  const page = { itemNumber: cahayaItemNumber(slides, index), itemCount };
  const layout = style?.editorialStyle?.chLayout ?? style?.chLayout;
  const panorama = layout === "panorama" ? cahayaPanorama(slides, index) : undefined;
  if (!panorama || panorama.owner === index) return { content, ...page, ...(panorama ? { panorama } : {}) };
  const { image, cropX, cropY } = slides[panorama.owner].content || {};
  return { content: { ...content, image, cropX, cropY }, ...page, panorama };
}

const num = (value: unknown) => (value === undefined || value === null || value === "" ? undefined : Number(value));
const text = (value: unknown) => (value === undefined || value === null ? "" : String(value));

export function slideEditorialCopy(slideType: string | undefined, content: Record<string, any>) {
  // Classic's extra pages (two photos, grid, caption, text) title with `heading` and `body` like text + photo.
  if (slideType && ["twoImage", "grid4", "imageCaption", "textOnly", "photos", "textPhotos", "product", "eventCover", "eventMoment", "eventStats", "eventSpotlight", "eventRundown", "eventRecap"].includes(slideType)) return { headline: text(content.heading), summary: text(content.body) };
  const titleKey = slideType === "textImage" ? "heading" : slideType === "quote" ? "quote" : slideType === "closing" ? "cta" : slideType === "fullImage" ? "headline" : "title";
  const summaryKey = slideType === "textImage" ? "body" : slideType === "quote" ? "note" : slideType === "closing" ? "handle" : "subtitle";
  return { headline: text(content[titleKey] ?? content.title ?? content.heading ?? content.headline), summary: text(content[summaryKey]) };
}

/**
 * Satu-satunya pemetaan slide → HTML untuk desain gambar.
 * Menambah template baru cukup di sini, bukan di tiap renderer.
 */
/** Cinema, Notes and News Poster: a second photo when the page splits its photo area or adds a circle. */
function pagePhotos(c: Record<string, any>, images: ImageSlideInput["images"]) {
  const mediaLayout = mediaLayoutOf(c.mediaLayout);
  return mediaLayout === "single" ? {} : {
    mediaLayout, circlePosition: circlePositionOf(c.circlePosition), secondaryImageUrl: images.secondary,
    secondaryCropX: num(c.secondaryCropX), secondaryCropY: num(c.secondaryCropY),
  };
}

const COVER_TITLE_SIZE: Record<string, number> = { classic: 68, spotlight: 59, cinema: 64, notes: 72, "news-poster": 72, "single-image": 64, "quote-card": 56, "tweet-card": 46, "fact-card": 58, "news-new": 60 };
const PAGE_TITLE_SIZE: Record<string, number> = { twoImage: 48, grid4: 44, imageCaption: 40, quote: 60, textOnly: 60, closing: 64 };
/**
 * The title size (px of a 1080 wide page) a design draws while the page and the template store none:
 * where the editor's size slider starts. The renderers keep their own numbers;
 * tests/title_size_default.test.ts compares the documents. Undefined for designs with their own title rules.
 */
export function defaultTitleSize(design: string | undefined, slideType: string, pageLayout = false): number | undefined {
  const cover = COVER_TITLE_SIZE[design || ""];
  if (!cover || slideType === "fullImage") return undefined;
  const classicPage = isClassicPageType(slideType) && (PAGE_LAYOUT_DESIGNS as readonly string[]).includes(design!)
    && (design === "classic" || pageLayout || !["quote", "closing"].includes(slideType));
  return classicPage ? PAGE_TITLE_SIZE[slideType] : cover;
}

/** One image slide as a document (a design that picks Space Grotesk, Plus Jakarta Sans or Archivo gets that face embedded). */
export function renderImageSlideHtml(input: ImageSlideInput): string {
  return withOptionalFonts(renderSlideDocument(input), (input as { fontOrigin?: string }).fontOrigin);
}

function renderSlideDocument(input: ImageSlideInput): string {
  const { design, content: c, images, logoUrl, brand, fontOrigin, imageSlots, slideId } = input;
  // A resolved custom footer travels as the footer image, so every design picks it up unchanged.
  const useResolvedFooter = Boolean(input.customFooterUrl) && input.style?.footerType === "custom";
  const footerUrl = useResolvedFooter ? input.customFooterUrl : input.footerUrl;
  const style = useResolvedFooter ? { ...input.style, footerType: "official-socials" } : input.style;
  const { headline, summary } = slideEditorialCopy(input.slideType, c);

  // Bincang: the extra pages (picture pages, Produk, event pages) in its own look.
  if (design === "bincang" && isExtraPageType(input.slideType)) {
    return renderBincangPageHtml({
      slideType: input.slideType, headline, summary, badge: text(c.badge), source: text(c.source),
      photos: [
        { url: images.primary, x: num(c.cropX), y: num(c.cropY), zoom: num(c.cropZoom) },
        { url: images.secondary, x: num(c.secondaryCropX), y: num(c.secondaryCropY), zoom: num(c.secondaryCropZoom) },
        { url: images.tertiary, x: num(c.tertiaryCropX), y: num(c.tertiaryCropY), zoom: num(c.tertiaryCropZoom) },
        { url: images.quaternary, x: num(c.quaternaryCropX), y: num(c.quaternaryCropY), zoom: num(c.quaternaryCropZoom) },
      ],
      photoSplit: num(c.photoSplit), photoArrange: typeof c.photoArrange === "string" ? c.photoArrange : undefined, productInfo: text(c.productInfo),
      event: { date: text(c.eventDate), place: text(c.eventPlace), label: text(c.momentLabel), handle: text(c.handle), stats: Array.isArray(c.stats) ? c.stats : [] },
      slideNumber: input.slideNumber, slideCount: input.slideCount, style, imageSlots, slideId, brandName: brand?.name, brandTagline: brand?.tagline,
    });
  }

  // Bincang: one renderer, the layout is in the template's page style (nkLayout).
  if (design === "bincang") {
    return renderBincangHtml({
      layout: (BINCANG_LAYOUTS.includes(style?.nkLayout) ? style!.nkLayout : "kabar") as BincangLayout,
      slideType: input.slideType, headline, summary, badge: text(c.badge), source: text(c.source),
      imageUrl: images.primary, cropX: num(c.cropX), cropY: num(c.cropY),
      secondaryImageUrl: images.secondary, secondaryCropX: num(c.secondaryCropX), secondaryCropY: num(c.secondaryCropY), itemPhoto: c.nkPhoto, numberText: text(c.nkNumber), extra: text(c.nkExtra),
      slideNumber: input.slideNumber, slideCount: input.slideCount, style, imageSlots, slideId, brandName: brand?.name, brandTagline: brand?.tagline,
    });
  }

  // The Stiker kit: the extra pages (picture pages, Produk, event pages) in its own look.
  if (design === "stiker" && isExtraPageType(input.slideType)) {
    return renderStikerPageHtml({
      slideType: input.slideType, headline, summary, badge: text(c.badge), source: text(c.source),
      photos: [
        { url: images.primary, x: num(c.cropX), y: num(c.cropY), zoom: num(c.cropZoom) },
        { url: images.secondary, x: num(c.secondaryCropX), y: num(c.secondaryCropY), zoom: num(c.secondaryCropZoom) },
        { url: images.tertiary, x: num(c.tertiaryCropX), y: num(c.tertiaryCropY), zoom: num(c.tertiaryCropZoom) },
        { url: images.quaternary, x: num(c.quaternaryCropX), y: num(c.quaternaryCropY), zoom: num(c.quaternaryCropZoom) },
      ],
      photoSplit: num(c.photoSplit), photoArrange: typeof c.photoArrange === "string" ? c.photoArrange : undefined, productInfo: text(c.productInfo),
      event: { date: text(c.eventDate), place: text(c.eventPlace), label: text(c.momentLabel), handle: text(c.handle), stats: Array.isArray(c.stats) ? c.stats : [] },
      slideNumber: input.slideNumber, slideCount: input.slideCount, style, imageSlots, slideId,
      logoUrl, logoAltUrl: input.logoAltUrl, brand, fontOrigin,
    });
  }

  // The Stiker kit: one renderer, the layout is in the template's page style (mkLayout).
  if (design === "stiker") {
    return renderStikerHtml({
      layout: style?.mkLayout, slideType: input.slideType, headline, summary, badge: text(c.badge), source: text(c.source),
      imageUrl: images.primary, cropX: num(c.cropX), cropY: num(c.cropY), numberText: text(c.nkNumber),
      slideNumber: input.slideNumber, slideCount: input.slideCount, style, imageSlots, slideId,
      logoUrl, logoAltUrl: input.logoAltUrl, brand, fontOrigin,
    });
  }

  // Cahaya (chLayout, dark or light in chTheme) and Arcade (arLayout): one renderer each.
  if (design === "cahaya" || design === "arcade") {
    const page = {
      slideType: input.slideType, headline, summary, badge: text(c.badge), source: text(c.source), imageUrl: images.primary, cropX: num(c.cropX), cropY: num(c.cropY),
      secondaryImageUrl: images.secondary, secondaryCropX: num(c.secondaryCropX), secondaryCropY: num(c.secondaryCropY),
      numberText: text(c.nkNumber), extra: text(c.nkExtra), stats: c.stats, itemNumber: input.itemNumber, slideNumber: input.slideNumber, slideCount: input.slideCount,
      style, imageSlots, slideId, logoUrl, brand, fontOrigin,
    };
    return design === "arcade" ? renderArcadeHtml(page) : renderCahayaHtml({ ...page, itemCount: input.itemCount, panorama: input.panorama });
  }

  // Kutipan + Gambar and Judul Foto: one renderer, the layout in the template's page style (cleanLayout).
  if (design === "clean") {
    return renderCleanHtml({
      slideType: input.slideType, headline, summary, badge: text(c.badge), source: text(c.source), imageUrl: images.primary, cropX: num(c.cropX), cropY: num(c.cropY),
      secondaryImageUrl: images.secondary, secondaryCropX: num(c.secondaryCropX), secondaryCropY: num(c.secondaryCropY),
      // Picture pages: up to four pictures, each with its zoom, and how they share the area.
      tertiaryImageUrl: images.tertiary, tertiaryCropX: num(c.tertiaryCropX), tertiaryCropY: num(c.tertiaryCropY),
      quaternaryImageUrl: images.quaternary, quaternaryCropX: num(c.quaternaryCropX), quaternaryCropY: num(c.quaternaryCropY),
      zooms: [num(c.cropZoom), num(c.secondaryCropZoom), num(c.tertiaryCropZoom), num(c.quaternaryCropZoom)],
      photoSplit: num(c.photoSplit), photoArrange: typeof c.photoArrange === "string" ? c.photoArrange : undefined, productInfo: text(c.productInfo),
      event: { date: text(c.eventDate), place: text(c.eventPlace), label: text(c.momentLabel), handle: text(c.handle), stats: Array.isArray(c.stats) ? c.stats : [] },
      style, imageSlots, slideId, logoUrl, logoAltUrl: input.logoAltUrl, brand, fontOrigin,
    });
  }

  // A builder design: the document travels in the output config (style.layerDoc).
  if (design === "layers") {
    const parsed = normalizeLayerDoc(input.style?.layerDoc);
    if ("error" in parsed) return `<!doctype html><html lang="id"><body style="margin:0;display:grid;place-items:center;height:100vh;font:600 16px Inter,Arial,sans-serif;color:#6b7280;background:#f3f4f6" data-layout-ready="true">Template tidak ditemukan</body></html>`;
    return renderLayersHtml({ doc: parsed.doc, content: c, images: { primary: images.primary, secondary: images.secondary, tertiary: images.tertiary }, brand, logoUrl, logoAltUrl: input.logoAltUrl, footerUrl, fontOrigin, imageSlots, slideId,
      // The editor's main preview (the one that marks image slots): every layer names itself and its panel, so a click opens that element's controls.
      hitTargets: imageSlots === true });
  }

  if (input.slideType === "fullImage") {
    return renderFullImageHtml({
      imageUrl: images.primary, cropX: num(c.cropX), cropY: num(c.cropY),
      headline: text(c.headline), source: text(c.source), overlay: c.overlay, style, fontOrigin, imageSlots, slideId,
      showLogo: c.showLogo === true, showFooter: c.showFooter === true, brand, logoUrl, logoAltUrl: input.logoAltUrl, footerUrl,
    });
  }

  // Extra page layouts: always in Classic; in the other designs only for pages made from the
  // layout gallery (marked pageLayout), so older Editorial V1 quote and closing slides keep their look.
  if (isClassicPageType(input.slideType) && (PAGE_LAYOUT_DESIGNS as readonly string[]).includes(design)
    && (design === "classic" || c.pageLayout === true || !["quote", "closing"].includes(input.slideType))) {
    return renderClassicPageHtml({ design, slideType: input.slideType, content: c, images, style, logoUrl, logoAltUrl: input.logoAltUrl, footerUrl, brand, fontOrigin, imageSlots, slideId });
  }

  if (design === "ranking-list") {
    return renderRankingListHtml({ content: c, style, rowImages: images.rows, rowLogos: images.rowLogos, brand, logoUrl, logoAltUrl: input.logoAltUrl, footerUrl, customFooterUrl: input.customFooterUrl, fontOrigin, imageSlots: input.imageSlots });
  }

  if (design === "single-image") return renderSingleImageHtml({ design, headline, summary, category: text(c.badge), source: text(c.source), author: c.showByline === false ? "" : text(c.author), bylinePrefix: c.bylinePrefix === undefined ? undefined : text(c.bylinePrefix), imageUrl: images.primary, cropX: num(c.cropX), cropY: num(c.cropY), logoUrl, logoAltUrl: input.logoAltUrl, footerUrl, brand, style, fontOrigin, imageSlots, slideId });

  // Tweet: the slide carries the tweet (title = its text, tweet* fields); the photo is optional.
  if (design === "tweet-card") return renderTweetCardHtml({ text: text(c.title ?? c.headline), content: c, imageUrl: images.primary, cropX: num(c.cropX), cropY: num(c.cropY), logoUrl, logoAltUrl: input.logoAltUrl, footerUrl, brand, style, fontOrigin, imageSlots, slideId });

  if (design === "quote-card") return renderQuoteCardHtml({ design, headline, source: text(c.source), imageUrl: images.primary, cropX: num(c.cropX), cropY: num(c.cropY), logoUrl, logoAltUrl: input.logoAltUrl, footerUrl, brand, style, fontOrigin, imageSlots, slideId });

  if (design === "news-poster") return renderNewsPosterHtml({ design, headline, summary, category: text(c.badge), source: text(c.source), imageUrl: images.primary, cropX: num(c.cropX), cropY: num(c.cropY), ...pagePhotos(c, images), logoUrl, footerUrl, brand, style, fontOrigin, imageSlots, slideId });

  if (design === "cinema" || design === "notes") return renderCinemaImageHtml({ design, headline, summary, category: text(c.badge), source: text(c.source), imageUrl: images.primary, cropX: num(c.cropX), cropY: num(c.cropY), ...pagePhotos(c, images), logoUrl, footerUrl, brand, style, fontOrigin, imageSlots, slideId });

  if (design === "fact-card") {
    return renderFactCardHtml({
      highlight: text(c.badge), headline, facts: text(c.facts), source: text(c.source),
      imageUrl: images.primary, cropX: num(c.cropX), cropY: num(c.cropY), logoUrl, footerUrl, brand, style, fontOrigin, imageSlots, slideId,
    });
  }

  if (design === "news-new") {
    return renderNewsNewHtml({
      highlight: text(c.badge), headline, summary, source: text(c.source),
      images: [
        { url: images.primary || "", cropX: num(c.cropX), cropY: num(c.cropY) },
        { url: images.secondary || "", cropX: num(c.secondaryCropX), cropY: num(c.secondaryCropY) },
        { url: images.tertiary || "", cropX: num(c.tertiaryCropX), cropY: num(c.tertiaryCropY) },
      ],
      logoUrl, footerUrl, brand, style, fontOrigin, imageSlots, slideId,
    });
  }

  return renderEditorialHtml({
    design,
    imageUrl: images.primary,
    // Inset hanya dipakai Spotlight; desain lain mengabaikannya (sama seperti render server sebelumnya).
    secondaryImageUrl: design === "spotlight" || (design === "classic" && mediaLayoutOf(c.mediaLayout) !== "single") ? images.secondary : undefined,
    mediaLayout: design === "classic" || design === "spotlight" ? mediaLayoutOf(c.mediaLayout) : undefined,
    circlePosition: circlePositionOf(c.circlePosition),
    headline, category: text(c.badge), summary, source: text(c.source),
    logoUrl, logoAltUrl: input.logoAltUrl, footerUrl, brand,
    cropX: num(c.cropX), cropY: num(c.cropY),
    secondaryCropX: num(c.secondaryCropX), secondaryCropY: num(c.secondaryCropY),
    style, fontOrigin, imageSlots, slideId,
  });
}
