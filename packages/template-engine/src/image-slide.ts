import { renderEditorialHtml, renderFullImageHtml } from "./editorial-designs";
import { renderMokulturNewsNewHtml } from "./news-new";
import { renderMokulturFactCardHtml } from "./fact-card";

export type ImageDesign = "classic" | "spotlight" | "news-new" | "fact-card";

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
  images: { primary?: string; secondary?: string; tertiary?: string };
  logoUrl?: string;
  footerUrl?: string;
  style: Record<string, any>;
}

const num = (value: unknown) => (value === undefined || value === null || value === "" ? undefined : Number(value));
const text = (value: unknown) => (value === undefined || value === null ? "" : String(value));

/**
 * Satu-satunya pemetaan slide → HTML untuk desain gambar.
 * Menambah template baru cukup di sini, bukan di tiap renderer.
 */
export function renderImageSlideHtml(input: ImageSlideInput): string {
  const { design, content: c, images, logoUrl, footerUrl, style } = input;
  const headline = text(c.title || c.heading);

  if (input.slideType === "fullImage") {
    return renderFullImageHtml({
      imageUrl: images.primary, cropX: num(c.cropX), cropY: num(c.cropY),
      headline: text(c.headline), source: text(c.source), overlay: c.overlay,
    });
  }

  if (design === "fact-card") {
    return renderMokulturFactCardHtml({
      highlight: text(c.badge), headline, facts: text(c.facts), source: text(c.source),
      imageUrl: images.primary, cropX: num(c.cropX), cropY: num(c.cropY), logoUrl, footerUrl, style,
    });
  }

  if (design === "news-new") {
    return renderMokulturNewsNewHtml({
      highlight: text(c.badge), headline, summary: text(c.subtitle || c.body), source: text(c.source),
      images: [
        { url: images.primary || "", cropX: num(c.cropX), cropY: num(c.cropY) },
        { url: images.secondary || "", cropX: num(c.secondaryCropX), cropY: num(c.secondaryCropY) },
        { url: images.tertiary || "", cropX: num(c.tertiaryCropX), cropY: num(c.tertiaryCropY) },
      ],
      logoUrl, footerUrl, style,
    });
  }

  return renderEditorialHtml({
    design,
    imageUrl: images.primary,
    // Inset hanya dipakai Spotlight; desain lain mengabaikannya (sama seperti render server sebelumnya).
    secondaryImageUrl: design === "spotlight" ? images.secondary : undefined,
    headline, category: text(c.badge), summary: text(c.subtitle || c.body), source: text(c.source),
    logoUrl, footerUrl,
    cropX: num(c.cropX), cropY: num(c.cropY),
    secondaryCropX: num(c.secondaryCropX), secondaryCropY: num(c.secondaryCropY),
    style,
  });
}
