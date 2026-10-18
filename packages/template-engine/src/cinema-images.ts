import { editorialFooterHtml } from "./editorial-footer";
import { renderCategoryBadges } from "./category-badges";
import { CLASSIC_PAGE_SLIDE_TYPES, IMAGE_BASE_SLIDE_TYPES, MOKULTUR_WHITE_IMAGES } from "./classic-white";
import { escapeEditorialText as esc, formatEditorialText, type EditorialInput } from "./editorial-designs";
import { editorialHighlightScript, editorialDecorationCss, editorialFontCss, EDITORIAL_FONT_OPTIONS, resolveEditorialStyles } from "./editorial-style";
import { EMPTY_BRAND, primaryLogoName } from "./brand";
import { imageSlotHead, imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";
import { mediaLayoutCss, mediaLayoutMarkup, pageMediaLayout } from "./media-layouts";

export const MOKULTUR_CINEMA_IMAGES = {
  ...MOKULTUR_WHITE_IMAGES,
  id: "tmpl_mokultur_cinema_images", slug: "mokultur-cinema-images", name: "Cinema",
  slideTypes: { ...IMAGE_BASE_SLIDE_TYPES, ...CLASSIC_PAGE_SLIDE_TYPES },
};
export const MOKULTUR_NOTES_IMAGES = {
  ...MOKULTUR_WHITE_IMAGES,
  id: "tmpl_mokultur_notes_images", slug: "mokultur-notes-images", name: "Editorial Notes",
  slideTypes: { ...IMAGE_BASE_SLIDE_TYPES, ...CLASSIC_PAGE_SLIDE_TYPES },
};

/** Two editorial compositions; shared by thumbnails, preview, and both exporters. */
export function renderCinemaImageHtml(input: EditorialInput): string {
  const notes = input.design === "notes";
  const brand = input.brand || EMPTY_BRAND;
  // Editor preview: the media box (and a custom footer) are image slots.
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const style = resolveEditorialStyles(input.style, input.design);
  const font = (id: string) => EDITORIAL_FONT_OPTIONS.find(f => f.id === id)?.value || EDITORIAL_FONT_OPTIONS[0].value;
  const crop = (v?: number) => Number.isFinite(Number(v)) ? Math.min(100, Math.max(0, Number(v))) : 50;
  const typography = (part: typeof style.headline, fallback: number) => `font-family:${font(part.fontFamily)};font-size:${(part.fontSize || fallback) / 10.8}cqw;font-weight:${part.fontWeight};line-height:${part.lineHeight};letter-spacing:${part.letterSpacing / 10.8}cqw;color:${part.color};text-align:${part.textAlign}`;
  const logoAlign = style.logoPosition === "right" ? "flex-end" : style.logoPosition === "center" ? "center" : "flex-start";
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${editorialFontCss(input.fontOrigin)}*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:Inter,Arial,sans-serif}
  main{position:relative;width:100%;aspect-ratio:4/5;overflow:hidden;background:${style.backgroundColor || (notes ? "#F2EDE3" : "#13151B")};color:${style.headline.color};padding:5.5cqw;display:flex;flex-direction:column;gap:3cqw}
  .brand{height:4cqw;display:flex;justify-content:${logoAlign};flex:none}.brand img{height:100%;max-width:30cqw;object-fit:contain;transform:scale(${style.logoScale});transform-origin:${style.logoPosition} center}
  .media{height:${notes ? 46 : 64}cqw;flex:none;overflow:hidden;border-radius:${(style.mediaRadius ?? (notes ? 0 : 20)) / 10.8}cqw;background:${notes ? "#E2DCCD" : "#202530"};display:grid;place-items:center}.media img{width:100%;height:100%;object-fit:${style.mediaFit};object-position:${crop(input.cropX)}% ${crop(input.cropY)}%}.missing{font-size:2cqw}
  .copy{display:flex;flex:1;min-height:0;flex-direction:column;gap:1.7cqw;overflow:hidden}.badge{align-self:${style.category.textAlign === "center" ? "center" : style.category.textAlign === "right" ? "flex-end" : "flex-start"};padding:.5cqw 1.1cqw;background:${style.category.backgroundColor};color:${style.category.color};font-family:${font(style.category.fontFamily)};font-size:${(style.category.fontSize || 22) / 10.8}cqw;font-weight:${style.category.fontWeight}}
  h1{margin:0;${typography(style.headline, notes ? 72 : 64)};overflow-wrap:anywhere}h1 strong{font-weight:900}.summary{margin:0;${typography(style.summary, 26)};white-space:pre-wrap;overflow-wrap:anywhere}.source{margin:auto 0 0;padding-top:1.5cqw;font-family:${font(style.source.fontFamily)};font-size:${(style.source.fontSize || 16) / 10.8}cqw;font-weight:${style.source.fontWeight};text-align:${style.source.textAlign};color:${style.source.color};overflow-wrap:anywhere}
  ${notes ? ".copy{order:1}.media{order:2}.brand{border-bottom:.12cqw solid currentColor;padding-bottom:1cqw;height:5cqw}" : ""}
  main>.mk-footer{order:3}
  ${editorialDecorationCss(style, ".badge")}
  ${pageMediaLayout(input) !== "single" ? mediaLayoutCss(notes ? "#F2EDE3" : "#13151B", notes ? "#F2EDE3" : "#FAF4E3") : ""}</style>${imageSlotHead(slots.on)}</head><body><main data-design="${input.design}">
  ${style.logoVisible && input.logoUrl ? `<div class="brand"><img src="${esc(input.logoUrl)}" alt="${esc(primaryLogoName(brand))}"></div>` : ""}
  ${pageMediaLayout(input) !== "single" ? `<div class="media" style="position:relative">${mediaLayoutMarkup(input, slots, style.mediaFit)}</div>` : `<div class="media"${slideSlotAttrs(slots, "image", "Gambar utama", !input.imageUrl)}${slots.on ? ' style="position:relative"' : ""}>${input.imageUrl ? `<img src="${esc(input.imageUrl)}" alt="Visual editorial">` : slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : '<span class="missing">Pilih gambar</span>'}</div>`}
  <section class="copy"><div class="editorial-category-row">${renderCategoryBadges(input.category, brand.category.toUpperCase(), "badge")}</div><h1>${formatEditorialText(input.headline ?? "")}</h1>${input.summary ? `<p class="summary">${esc(input.summary)}</p>` : ""}${input.source ? `<p class="source">${esc(input.source)}</p>` : ""}</section>
  ${editorialFooterHtml(style, { brand: input.brand, footerUrl: input.footerUrl, logoUrl: input.logoUrl, slots }, 3, style.source.color)}
  </main><script>(async()=>{await document.fonts.ready;const copy=document.querySelector('.copy'),title=document.querySelector('h1');if(${style.headline.autoFit}){let size=parseFloat(getComputedStyle(title).fontSize);const minimum=28*document.querySelector('main').clientWidth/1080;while(copy.scrollHeight>copy.clientHeight+1&&size>minimum){size=Math.max(minimum,size-1);title.style.fontSize=size+'px';}}document.body.dataset.layoutReady='true';})();</script>${editorialHighlightScript(style)}</body></html>`;
}
