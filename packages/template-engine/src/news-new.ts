import { editorialFooterHtml } from "./editorial-footer";
import { renderCategoryBadges } from "./category-badges";
import type { TemplateDefinition } from "./index";
import { editorialHighlightScript, editorialDecorationCss, editorialFontCss, EDITORIAL_FONT_OPTIONS, resolveEditorialStyles, type EditorialStyleOverrides } from "./editorial-style";
import { adaptiveImageLayoutScript, escapeEditorialText, formatEditorialText } from "./editorial-designs";
import { EMPTY_BRAND, primaryLogoName, type WorkspaceBrand } from "./brand";
import { imageSlotAddRow, imageSlotHead, imageSlotPlaceholder, slideSlotAddButton, slideSlotAttrs, type SlideSlots } from "./image-slots";

export const MOKULTUR_NEWS_NEW_IMAGES: TemplateDefinition = {
  id: "tmpl_mokultur_news_new_images",
  slug: "mokultur-news-new-images",
  name: "News New",
  type: "carousel",
  renderer: "html",
  dimensions: { width: 1080, height: 1350 },
  slideTypes: {
    cover: {
      type: "cover",
      name: "News New",
      description: "Single news image with an adaptive one-to-three-image collage.",
      defaultContent: {
        // Empty: the highlight falls back to the workspace brand's tagline.
        badge: "",
        title: "Judul berita",
        subtitle: "",
        source: "",
        image: "",
        secondaryImage: "",
        tertiaryImage: "",
      },
      fields: [
        { key: "badge", label: "Sorotan", type: "text", default: "" },
        { key: "title", label: "Headline", type: "textarea", required: true },
        { key: "subtitle", label: "Ringkasan", type: "textarea" },
        { key: "source", label: "Sumber / Copyright", type: "text" },
        { key: "image", label: "Gambar 1", type: "asset", required: true },
        { key: "secondaryImage", label: "Gambar 2", type: "asset" },
        { key: "tertiaryImage", label: "Gambar 3", type: "asset" },
      ],
    },
  },
};

export interface MokulturNewsNewImage {
  url: string;
  cropX?: number;
  cropY?: number;
}

export interface MokulturNewsNewInput {
  highlight?: string;
  headline?: string;
  summary?: string;
  source?: string;
  images: MokulturNewsNewImage[];
  logoUrl?: string;
  footerUrl?: string;
  /** The workspace brand (logo name, watermark, tagline, handles). */
  brand?: WorkspaceBrand;
  style?: EditorialStyleOverrides | Record<string, any>;
  /** Origin of /fonts-cors/google/ (editorialFontCss); empty = the page's own, renderers pass RENDER_ASSET_ORIGIN. */
  fontOrigin?: string;
  /**
   * Editor preview only: each source is an image slot (`image`, `secondaryImage`,
   * `tertiaryImage` of the slide, see image-slots.ts); empty ones get a placeholder or an add
   * button. Renders leave it off.
   */
  imageSlots?: boolean;
  /** The slide whose slots the preview marks. */
  slideId?: string;
}

/** The slide keys of the three sources, in order. */
const SOURCE_KEYS = ["image", "secondaryImage", "tertiaryImage"] as const;

function crop(value?: number): number {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(100, Math.max(0, number)) : 50;
}

function panelMarkup(images: MokulturNewsNewImage[]): string {
  const safeImages = images.filter((image) => image?.url).slice(0, 3);
  if (safeImages.length === 0) return '<div class="missing">Pilih minimal satu gambar</div>';
  return safeImages.map((image, index) => (
    `<div class="panel panel-${index + 1}"><img src="${escapeEditorialText(image.url)}" alt="" style="object-position:${crop(image.cropX)}% ${crop(image.cropY)}%"></div>`
  )).join("");
}

/**
 * The editor preview's media: the filled sources as panels (each marked with its own slot, so a
 * gap keeps "Gambar 3" on the third source), a placeholder when none is filled, and an add button
 * per empty source.
 */
function slotPanelMarkup(images: MokulturNewsNewImage[], slots: SlideSlots): string {
  const sources = SOURCE_KEYS.map((key, index) => ({ key, label: `Gambar ${index + 1}`, image: images[index] }));
  const filled = sources.filter((source) => source.image?.url);
  const panels = filled.length
    ? filled.map((source, index) => `<div class="panel panel-${index + 1}"${slideSlotAttrs(slots, source.key, source.label, false)}><img src="${escapeEditorialText(source.image.url)}" alt="" style="object-position:${crop(source.image.cropX)}% ${crop(source.image.cropY)}%"></div>`).join("")
    : `<div class="missing" style="position:relative"${slideSlotAttrs(slots, "image", "Gambar 1", true)}>${imageSlotPlaceholder(true, "inset:0", "lg")}</div>`;
  const add = sources.filter((source) => !source.image?.url && (filled.length || source.key !== "image")).map((source) => slideSlotAddButton(slots, source.key, source.label, source.key !== "image")).join("");
  return panels + imageSlotAddRow(add, "right:2.6cqw;bottom:2.6cqw;justify-content:flex-end");
}

export function renderMokulturNewsNewHtml(input: MokulturNewsNewInput): string {
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const images = input.images.filter((image) => image?.url).slice(0, 3);
  const count = Math.max(1, images.length);
  const styles = resolveEditorialStyles({ logoPosition: "center", ...input.style }, "news-new");
  const fontFamily = (id: string) => EDITORIAL_FONT_OPTIONS.find((font) => font.id === id)?.value || EDITORIAL_FONT_OPTIONS[0].value;
  const brand = input.brand || EMPTY_BRAND;
  const headline = input.headline?.trim() || "Judul berita";
  const highlight = input.highlight?.trim() || brand.tagline;
  const summary = input.summary?.trim() || "";
  const source = input.source?.trim() || "";
  const headlineSize = styles.headline.fontSize || 60;
  const logo = input.logoUrl ? escapeEditorialText(input.logoUrl) : "";
  // "NEWS ✦ <watermark>" line; left out when the brand has no watermark.
  const brandLine = brand.watermark ? `<div class="brand"><span>NEWS</span><span class="brand-mark" aria-hidden="true"></span><span>${escapeEditorialText(brand.watermark)}</span></div>` : "";
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${editorialFontCss(input.fontOrigin)}*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{font-family:Arial,Helvetica,sans-serif;background:${styles.backgroundColor || "#FFFFFF"};color:#050505;container-type:inline-size}main{position:relative;width:100%;height:auto;aspect-ratio:1080/1350;overflow:hidden;background:${styles.backgroundColor || "#FFFFFF"};display:flex;flex-direction:column;--adaptive-media-height:72.5cqw}
  .media{border-radius:${(styles.mediaRadius ?? 0) / 10.8}cqw;position:relative;flex:0 0 var(--adaptive-media-height);height:var(--adaptive-media-height);display:grid;background:#101010;overflow:hidden}.media.count-1{grid-template-columns:1fr}.media.count-2{grid-template-columns:1fr 1fr}.media.count-3{grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}.panel{position:relative;overflow:hidden;border-color:#101010;border-style:solid;border-width:0}.panel img{width:100%;height:100%;display:block;object-fit:${styles.mediaFit}}.count-2 .panel-1{border-right-width:.37cqw}.count-3 .panel-1{grid-row:1/3;border-right-width:.37cqw}.count-3 .panel-2{border-bottom-width:.19cqw}.count-3 .panel-3{border-top-width:.19cqw}.missing{display:flex;align-items:center;justify-content:center;color:#fff;font-size:2.59cqw;grid-column:1/-1;grid-row:1/-1}
  .logo-tile{position:absolute;z-index:3;left:${styles.logoPosition === "left" ? 13 : styles.logoPosition === "right" ? 87 : 50}%;top:3.2%;width:18%;height:6.2%;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.86);padding:1.1%;border-radius:.74cqw}.logo-tile img{width:100%;height:100%;object-fit:contain}
  .copy{position:relative;z-index:2;min-height:0;flex:1 1 auto;background:${styles.backgroundColor || "#FFFFFF"};padding:3.6% 8.2% 3.2%;display:flex;flex-direction:column;align-items:center;text-align:center;overflow:hidden}.copy>*{flex:none}
  .brand{height:3.4cqw;display:flex;align-items:center;justify-content:center;gap:1.48cqw;font-family:${fontFamily(styles.category.fontFamily)};font-size:2.59cqw;font-weight:900;letter-spacing:.02em}.brand-mark{width:2.04cqw;height:2.04cqw;background:${brand.highlight || "#F1FF32"};clip-path:polygon(50% 0,61% 38%,100% 50%,61% 62%,50% 100%,39% 62%,0 50%,39% 38%)}
  .highlight{max-width:100%;margin-top:1.8%;padding:.46cqw 1.2cqw .56cqw;background:${styles.category.backgroundColor};color:${styles.category.color};font-family:${fontFamily(styles.category.fontFamily)};font-size:${Math.round(styles.category.fontSize || 20) / 10.8}cqw;font-weight:${styles.category.fontWeight};line-height:1.1;letter-spacing:${(styles.category.letterSpacing || 0) / 10.8}cqw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  h1{width:100%;margin:2.4% 0 0;font-family:${fontFamily(styles.headline.fontFamily)};font-size:${headlineSize / 10.8}cqw;line-height:${styles.headline.lineHeight};letter-spacing:${styles.headline.letterSpacing / 10.8}cqw;font-weight:${styles.headline.fontWeight};color:${styles.headline.color};text-align:${styles.headline.textAlign};overflow-wrap:anywhere}h1 strong{font-weight:900}h1 em{font-style:italic}
  .source{width:94%;margin-top:1.4%;font-family:${fontFamily(styles.source.fontFamily)};font-size:${(styles.source.fontSize || 18) / 10.8}cqw;line-height:1.25;font-weight:${styles.source.fontWeight};color:${styles.source.color};text-align:${styles.source.textAlign};overflow-wrap:anywhere}.summary{width:94%;margin:2.3% 0 0;font-family:${fontFamily(styles.summary.fontFamily)};font-size:${(styles.summary.fontSize || 24) / 10.8}cqw;line-height:${styles.summary.lineHeight};font-weight:${styles.summary.fontWeight};color:${styles.summary.color};text-align:${styles.summary.textAlign};overflow-wrap:anywhere}
  .footer{width:100%;margin-top:auto}
  ${editorialDecorationCss(styles, ".highlight")}
  </style>${imageSlotHead(slots.on)}</head><body><main data-adaptive-canvas data-adaptive-frame data-media-max="783" data-media-min="548" data-headline-min="28">
    <div class="media count-${count}" data-adaptive-media>${slots.on ? slotPanelMarkup(input.images, slots) : panelMarkup(images)}</div>
    ${styles.logoVisible && logo ? `<div class="logo-tile" style="transform:translateX(-50%) scale(${styles.logoScale});transform-origin:center top"><img src="${logo}" alt="${escapeEditorialText(primaryLogoName(brand))}"></div>` : ""}
    <section class="copy" data-adaptive-copy>
      ${brandLine}
      <div class="editorial-category-row">${renderCategoryBadges(highlight, brand.tagline, "highlight")}</div>
      <h1 data-adaptive-headline data-auto-fit="${styles.headline.autoFit}">${formatEditorialText(headline)}</h1>
      ${source ? `<div class="source">${escapeEditorialText(source)}</div>` : ""}
      ${summary ? `<p class="summary">${escapeEditorialText(summary)}</p>` : ""}
      <div class="footer">${editorialFooterHtml(styles, { brand: input.brand, footerUrl: input.footerUrl, logoUrl: input.logoUrl, slots }, 2.78)}</div>
    </section>
  </main>${adaptiveImageLayoutScript()}${editorialHighlightScript(styles)}</body></html>`;
}
