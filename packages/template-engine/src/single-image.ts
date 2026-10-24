import { editorialFooterHtml } from "./editorial-footer";
import { renderCategoryBadges } from "./category-badges";
import { CLASSIC_PAGE_SLIDE_TYPES, IMAGE_BASE_SLIDE_TYPES, MOKULTUR_WHITE_IMAGES } from "./classic-white";
import { escapeEditorialText as esc, formatEditorialText, type EditorialInput } from "./editorial-designs";
import { editorialHighlightScript, editorialDecorationCss, editorialFontCss, EDITORIAL_FONT_OPTIONS, resolveEditorialStyles } from "./editorial-style";
import { EMPTY_BRAND, brandLogos } from "./brand";
import { imageSlotHead, imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";

export const MOKULTUR_SINGLE_IMAGE = {
  ...MOKULTUR_WHITE_IMAGES,
  id: "tmpl_mokultur_single_image",
  slug: "mokultur-single-image",
  name: "Single Image",
  // More pages (two photos, grid, quote…) come from the layout gallery, drawn in this design's palette.
  slideTypes: { ...IMAGE_BASE_SLIDE_TYPES, ...CLASSIC_PAGE_SLIDE_TYPES },
};

/**
 * One photo on top, a dark panel below with logo, category, headline and byline.
 * Shared by live preview and both image exporters. Canvas is 4:5 (1080 × 1350).
 */
export function renderSingleImageHtml(input: EditorialInput): string {
  const style = resolveEditorialStyles(input.style, "single-image");
  const font = (id: string) => EDITORIAL_FONT_OPTIONS.find(f => f.id === id)?.value || EDITORIAL_FONT_OPTIONS[0].value;
  const crop = (value?: number) => Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50;
  const type = (part: typeof style.headline, size: number) => `font-family:${font(part.fontFamily)};font-size:${(part.fontSize || size) / 10.8}cqw;font-weight:${part.fontWeight};line-height:${part.lineHeight};letter-spacing:${part.letterSpacing / 10.8}cqw;text-align:${part.textAlign};color:${part.color}`;
  const small = (part: typeof style.source, size: number) => `font-family:${font(part.fontFamily)};font-size:${(part.fontSize || size) / 10.8}cqw;font-weight:${part.fontWeight};letter-spacing:${(part.letterSpacing || 0) / 10.8}cqw;text-align:${part.textAlign};color:${part.color}`;
  // The canvas is 125cqw tall; photo height is a share of it.
  const photo = 125 * style.photoHeight / 100;
  const fade = photo * 0.55 * style.gradientStrength / 100;
  const flexAlign = (value: string) => value === "right" ? "flex-end" : value === "center" ? "center" : "flex-start";
  // Logo and category align independently: the row follows the category, the logo picks its own side.
  const justify = flexAlign(style.logoPosition);
  const inlineLogo = style.logoPosition === "right" ? "order:1" : style.logoPosition === "center" ? "flex-basis:100%;justify-content:center" : "order:-1";
  const author = (input.author || "").trim();
  const prefix = (input.bylinePrefix ?? "Oleh").trim();
  const bg = style.backgroundColor || "#13151B";
  const workspaceBrand = input.brand || EMPTY_BRAND;
  // logoVariant: main logo, second logo or both (brandLogos); a logo the brand lacks is left out.
  const brandImages = brandLogos({ brand: workspaceBrand, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, style.logoVariant)
    .map((logo) => `<img class="brand" src="${esc(logo.src)}" alt="${esc(logo.alt)}">`).join("");
  const logos = !style.logoVisible || !brandImages ? "" : `<div class="logos">${brandImages}</div>`;
  const onTop = style.logoPlacement === "top";
  // Editor preview: the photo (and a custom footer) are image slots.
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const footer = editorialFooterHtml(style, { brand: input.brand, footerUrl: input.footerUrl, logoUrl: input.logoUrl, slots }, 3, style.byline.color);
  const badges = input.category?.trim() ? `<div class="editorial-category-row">${renderCategoryBadges(input.category, workspaceBrand.watermark, "category")}</div>` : "";
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${editorialFontCss(input.fontOrigin)}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:Inter,Arial,sans-serif}
  main{position:relative;width:100%;aspect-ratio:4/5;background:${bg};overflow:hidden}
  .photo{position:absolute;inset:0 0 auto;height:${photo}cqw;background:#262A33;border-radius:${(style.mediaRadius || 0) / 10.8}cqw;overflow:hidden;display:grid;place-items:center}
  .photo img{width:100%;height:100%;object-fit:${style.mediaFit};object-position:${crop(input.cropX)}% ${crop(input.cropY)}%}
  .missing{font-size:2.4cqw;color:#9CA3AF}
  .fade{position:absolute;left:0;right:0;top:${photo - fade}cqw;height:${fade + 0.2}cqw;background:linear-gradient(to bottom,transparent,${bg});pointer-events:none}
  .panel{position:absolute;left:0;right:0;bottom:0;top:${photo}cqw;padding:6.5cqw 8cqw 6cqw;display:flex;flex-direction:column;overflow:hidden}
  .logos{display:flex;align-items:center;gap:${2.4 * style.logoScale}cqw;flex:none}
  .brand{height:${5.2 * style.logoScale}cqw;max-width:${26 * style.logoScale}cqw;object-fit:contain;flex:none}
  .top-logos{position:absolute;top:4.5cqw;left:6cqw;right:6cqw;display:flex;justify-content:${justify};filter:drop-shadow(0 .3cqw 1cqw rgba(0,0,0,.35))}
  .brand-row{display:flex;flex-wrap:wrap;align-items:center;gap:2cqw 4cqw;margin-bottom:3.4cqw;flex:none}
  .brand-row>.logos{${inlineLogo}}
  .brand-row .editorial-category-row{width:auto;flex:1 1 0;min-width:0}
  .category{margin:0;padding:.6cqw 1.6cqw;font-family:${font(style.category.fontFamily)};font-size:${(style.category.fontSize || 30) / 10.8}cqw;font-weight:${style.category.fontWeight};letter-spacing:${(style.category.letterSpacing ?? 1) / 10.8}cqw;color:${style.category.color};text-transform:uppercase;line-height:1.15}
  .copy{display:flex;flex-direction:column;gap:2cqw;flex:none}
  h1{margin:0;${type(style.headline, 64)};overflow-wrap:anywhere;text-wrap:pretty}h1 strong{font-weight:bolder;color:${style.headline.emphasisColor}}
  .summary{margin:0;${type(style.summary, 26)};white-space:pre-wrap;overflow-wrap:anywhere}
  .source{margin:${style.sourceGap / 10.8}cqw 0 0;${small(style.source, 16)};opacity:.8;overflow-wrap:anywhere;flex:none}
  .byline{margin:${style.bylineGap / 10.8}cqw 0 0;${small(style.byline, 26)};overflow-wrap:anywhere;flex:none}.byline strong{font-weight:${Math.min(900, style.byline.fontWeight + 300)}}
  .foot{margin-top:auto;padding-top:3cqw;flex:none}
  ${editorialDecorationCss(style, ".category")}
  </style>${imageSlotHead(slots.on)}</head><body><main data-design="single-image" data-adaptive-frame>
  <div class="photo"${slideSlotAttrs(slots, "image", "Gambar utama", !input.imageUrl)}>${input.imageUrl ? `<img src="${esc(input.imageUrl)}" alt="Visual utama">` : slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : '<span class="missing">Pilih gambar</span>'}</div>
  ${fade > 0 ? '<div class="fade" aria-hidden="true"></div>' : ""}
  ${onTop && logos ? `<div class="top-logos">${logos}</div>` : ""}
  <section class="panel">
  ${(!onTop && logos) || badges ? `<div class="brand-row">${onTop ? "" : logos}${badges}</div>` : ""}
  <div class="copy"><h1>${formatEditorialText(input.headline ?? "")}</h1>${input.summary ? `<p class="summary">${esc(input.summary)}</p>` : ""}</div>
  ${input.source ? `<p class="source">${esc(input.source)}</p>` : ""}
  ${author ? `<p class="byline">${prefix ? `${esc(prefix)} ` : ""}<strong>${esc(author)}</strong></p>` : ""}
  ${footer ? `<div class="foot">${footer}</div>` : ""}
  </section>
  </main><script>(async()=>{try{await document.fonts.ready;const panel=document.querySelector('.panel'),title=document.querySelector('h1');if(${style.headline.autoFit}){let size=parseFloat(getComputedStyle(title).fontSize);const min=28*document.querySelector('main').clientWidth/1080;while(panel.scrollHeight>panel.clientHeight+1&&size>min){size=Math.max(min,size-1);title.style.fontSize=size+'px';}}}finally{document.body.dataset.layoutReady='true';}})();</script>${editorialHighlightScript(style)}</body></html>`;
}
