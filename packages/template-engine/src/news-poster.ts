import { editorialFooterHtml } from "./editorial-footer";
import { renderCategoryBadges } from "./category-badges";
import { CLASSIC_PAGE_SLIDE_TYPES, IMAGE_BASE_SLIDE_TYPES, MOKULTUR_WHITE_IMAGES } from "./classic-white";
import { escapeEditorialText as esc, formatEditorialText, type EditorialInput } from "./editorial-designs";
import { editorialHighlightScript, editorialDecorationCss, editorialFontCss, EDITORIAL_FONT_OPTIONS, resolveEditorialStyles } from "./editorial-style";
import { EMPTY_BRAND, primaryLogoName } from "./brand";
import { imageSlotHead, imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";
import { mediaLayoutCss, mediaLayoutMarkup, pageMediaLayout } from "./media-layouts";

export const MOKULTUR_NEWS_POSTER_IMAGES = {
  ...MOKULTUR_WHITE_IMAGES,
  id: "tmpl_mokultur_news_poster_images",
  slug: "mokultur-news-poster-images",
  name: "News Poster",
  slideTypes: { ...IMAGE_BASE_SLIDE_TYPES, ...CLASSIC_PAGE_SLIDE_TYPES },
};

/** Photo-led news poster, shared by live preview and both image exporters. */
export function renderNewsPosterHtml(input: EditorialInput): string {
  const style = resolveEditorialStyles(input.style, "news-poster");
  const brand = input.brand || EMPTY_BRAND;
  // Editor preview: the photo (and a custom footer) are image slots.
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const font = (id: string) => EDITORIAL_FONT_OPTIONS.find(f => f.id === id)?.value || EDITORIAL_FONT_OPTIONS[0].value;
  const crop = (value?: number) => Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50;
  const type = (part: typeof style.headline, size: number) => `font-family:${font(part.fontFamily)};font-size:${(part.fontSize || size) / 10.8}cqw;font-weight:${part.fontWeight};line-height:${part.lineHeight};letter-spacing:${part.letterSpacing / 10.8}cqw;text-align:${part.textAlign};color:${part.color}`;
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${editorialFontCss(input.fontOrigin)}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:Arial,sans-serif}
  main{position:relative;width:100%;aspect-ratio:4/5;background:${style.backgroundColor};overflow:hidden}
  .photo{position:absolute;inset:0 0 auto;height:75cqw;background:#D9D5CE;border-radius:${(style.mediaRadius || 0) / 10.8}cqw;overflow:hidden;display:grid;place-items:center}.photo img{width:100%;height:100%;object-fit:${style.mediaFit};object-position:${crop(input.cropX)}% ${crop(input.cropY)}%}.missing{font-size:2.4cqw;color:#333333}
  .brand{position:absolute;top:3.5cqw;left:4cqw;right:4cqw;height:4.5cqw;display:flex;justify-content:${style.logoPosition === "right" ? "flex-end" : style.logoPosition === "center" ? "center" : "flex-start"}}.brand img{height:100%;max-width:30cqw;object-fit:contain;transform:scale(${style.logoScale});transform-origin:${style.logoPosition} top}
  .panel{position:absolute;inset:70cqw 0 0;background:${style.backgroundColor};padding:3.5cqw 6cqw 3cqw;display:flex;flex-direction:column;gap:1.5cqw}.panel:before{content:"";position:absolute;left:-5%;top:-3cqw;width:110%;height:6cqw;background:${style.backgroundColor};border-radius:50% 50% 0 0}.panel>*{position:relative}
  .category{margin:0;align-self:${style.category.textAlign === "right" ? "flex-end" : style.category.textAlign === "left" ? "flex-start" : "center"};padding:.3cqw 1cqw;background:${style.category.backgroundColor};font-family:${font(style.category.fontFamily)};font-size:${(style.category.fontSize || 22) / 10.8}cqw;font-weight:${style.category.fontWeight};color:${style.category.color};text-align:${style.category.textAlign};max-width:100%;overflow-wrap:anywhere}
  .copy{flex:1;min-height:0;display:flex;flex-direction:column;gap:1.7cqw;overflow:hidden}h1{margin:0;${type(style.headline, 72)};text-transform:uppercase;overflow-wrap:anywhere}h1 strong{font-weight:bolder;color:${style.headline.emphasisColor}}.summary{margin:0;${type(style.summary, 27)};white-space:pre-wrap;overflow-wrap:anywhere}
  .source{margin:0;font-family:${font(style.source.fontFamily)};font-size:${(style.source.fontSize || 15) / 10.8}cqw;font-weight:${style.source.fontWeight};text-align:${style.source.textAlign};color:${style.source.color};overflow-wrap:anywhere}.footer{display:block;width:39cqw;height:3.2cqw;object-fit:contain;margin:0 auto;flex:none}
  ${editorialDecorationCss(style, ".category")}
  ${pageMediaLayout(input) !== "single" ? mediaLayoutCss("#FFFFFF", "#FFFFFF") : ""}</style>${imageSlotHead(slots.on)}</head><body><main data-design="news-poster" data-adaptive-frame>
  ${pageMediaLayout(input) !== "single" ? `<div class="photo">${mediaLayoutMarkup(input, slots, style.mediaFit)}</div>` : `<div class="photo"${slideSlotAttrs(slots, "image", "Gambar utama", !input.imageUrl)}>${input.imageUrl ? `<img src="${esc(input.imageUrl)}" alt="Visual berita">` : slots.on ? imageSlotPlaceholder(true, "inset:0 0 8cqw", "lg") : '<span class="missing">Pilih gambar</span>'}</div>`}
  ${style.logoVisible && input.logoUrl ? `<div class="brand"><img src="${esc(input.logoUrl)}" alt="${esc(primaryLogoName(brand))}"></div>` : ""}
  <section class="panel"><div class="editorial-category-row">${renderCategoryBadges(input.category, brand.tagline, "category")}</div><div class="copy"><h1>${formatEditorialText(input.headline ?? "")}</h1>${input.summary ? `<p class="summary">${esc(input.summary)}</p>` : ""}</div>
  ${input.source ? `<p class="source">${esc(input.source)}</p>` : ""}${editorialFooterHtml(style, { brand: input.brand, footerUrl: input.footerUrl, logoUrl: input.logoUrl, slots }, 3.2, style.source.color)}</section>
  </main><script>(async()=>{try{await document.fonts.ready;const copy=document.querySelector('.copy'),title=document.querySelector('h1');if(${style.headline.autoFit}){let size=parseFloat(getComputedStyle(title).fontSize);const min=28*document.querySelector('main').clientWidth/1080;while(copy.scrollHeight>copy.clientHeight+1&&size>min){size=Math.max(min,size-1);title.style.fontSize=size+'px';}}}finally{document.body.dataset.layoutReady='true';}})();</script>${editorialHighlightScript(style)}</body></html>`;
}
