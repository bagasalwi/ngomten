import { editorialFooterHtml } from "./editorial-footer";
import { IMAGE_BASE_SLIDE_TYPES, MOKULTUR_WHITE_IMAGES } from "./classic-white";
import { escapeEditorialText as esc, formatEditorialText, type EditorialInput } from "./editorial-designs";
import { editorialHighlightScript, editorialFontCss, EDITORIAL_FONT_OPTIONS, resolveEditorialStyles, withSpaceGrotesk } from "./editorial-style";
import { EMPTY_BRAND, brandLogos } from "./brand";
import { imageSlotHead, imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";

export const MOKULTUR_QUOTE_CARD = {
  ...MOKULTUR_WHITE_IMAGES,
  id: "tmpl_mokultur_quote_card",
  slug: "mokultur-quote-card",
  name: "Kutipan",
  slideTypes: IMAGE_BASE_SLIDE_TYPES,
};

/**
 * A quote over a photo: the photo fills the top and fades into a dark page, the brand logos sit
 * centred on top, and the quote (the headline) is in a bright box with a black border and a hard
 * shadow, with an opening quote mark and the source ("Via Interview") as a tag below it. A bar in
 * the box colour carries the footer. Shared by live preview and both image exporters; 4:5.
 *
 * Colours: the box and the footer bar take the headline's background colour, the tag the
 * source's background colour, the page the background colour.
 */
export function renderQuoteCardHtml(input: EditorialInput): string {
  const style = resolveEditorialStyles(input.style, "quote-card");
  const font = (id: string) => EDITORIAL_FONT_OPTIONS.find(f => f.id === id)?.value || EDITORIAL_FONT_OPTIONS[0].value;
  const crop = (value?: number) => Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50;
  const type = (part: typeof style.headline, size: number) => `font-family:${font(part.fontFamily)};font-size:${(part.fontSize || size) / 10.8}cqw;font-weight:${part.fontWeight};line-height:${part.lineHeight};letter-spacing:${part.letterSpacing / 10.8}cqw;text-align:${part.textAlign};color:${part.color}`;
  const bg = style.backgroundColor || "#000000";
  const box = style.headline.backgroundColor || "#F2FF3A";
  const tag = (style.source as { backgroundColor?: string }).backgroundColor || "#FFD45E";
  // The canvas is 125cqw tall; the photo takes a share of it and fades into the page.
  const photo = 125 * style.photoHeight / 100;
  const fade = photo * 0.5 * style.gradientStrength / 100;
  const justify = style.logoPosition === "right" ? "flex-end" : style.logoPosition === "left" ? "flex-start" : "center";
  const workspaceBrand = input.brand || EMPTY_BRAND;
  const brandImages = brandLogos({ brand: workspaceBrand, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, style.logoVariant)
    .map((logo) => `<img class="brand" src="${esc(logo.src)}" alt="${esc(logo.alt)}">`).join("");
  const logos = style.logoVisible && brandImages ? `<div class="top-logos"><div class="logos">${brandImages}</div></div>` : "";
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const footer = editorialFooterHtml(style, { brand: input.brand, footerUrl: input.footerUrl, logoUrl: input.logoUrl, slots }, 3.4, "#000000");
  // With a footer bar the box sits above it; without one, near the bottom edge.
  const barHeight = footer ? 8.6 : 0;
  const boxBottom = footer ? barHeight + 5.2 : 6;
  const source = (input.source || "").trim();
  return withSpaceGrotesk(`<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${editorialFontCss(input.fontOrigin)}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:Inter,Arial,sans-serif}
  main{position:relative;width:100%;aspect-ratio:4/5;background:${bg};overflow:hidden}
  .photo{position:absolute;inset:0 0 auto;height:${photo}cqw;background:#262A33;overflow:hidden;display:grid;place-items:center}
  .photo img{width:100%;height:100%;object-fit:${style.mediaFit};object-position:${crop(input.cropX)}% ${crop(input.cropY)}%}
  .missing{font-size:2.4cqw;color:#9CA3AF}
  .fade{position:absolute;left:0;right:0;top:${photo - fade}cqw;height:${fade + 0.2}cqw;background:linear-gradient(to bottom,transparent,${bg});pointer-events:none}
  .top-logos{position:absolute;top:4.6cqw;left:6cqw;right:6cqw;display:flex;justify-content:${justify};filter:drop-shadow(0 .3cqw 1cqw rgba(0,0,0,.35))}
  .logos{display:flex;align-items:center;gap:${2.6 * style.logoScale}cqw}
  .brand{height:${4.8 * style.logoScale}cqw;max-width:${25 * style.logoScale}cqw;object-fit:contain;flex:none}
  .quote{position:absolute;left:5.2cqw;right:5.6cqw;bottom:${boxBottom}cqw;max-height:${125 - boxBottom - 16}cqw;padding:3.4cqw 4cqw 4.4cqw;background:${box};border:.55cqw solid #000;box-shadow:1.1cqw 1.1cqw 0 #000;display:flex;flex-direction:column;align-items:flex-start;overflow:hidden}
  .mark{font-family:'Space Grotesk',Inter,sans-serif;font-weight:700;font-size:17cqw;line-height:.62;height:7cqw;color:#000;margin:0 0 2.4cqw -.4cqw;user-select:none}
  h1{margin:0;${type(style.headline, 56)};overflow-wrap:anywhere;text-wrap:pretty;align-self:stretch}h1 strong{font-weight:bolder;color:${style.headline.emphasisColor}}
  .source{margin:${(style.sourceGap + 18) / 10.8}cqw 0 0;padding:.7cqw 1.7cqw;background:${tag};border:.4cqw solid #000;box-shadow:.7cqw .7cqw 0 #000;font-family:${font(style.source.fontFamily)};font-size:${(style.source.fontSize || 34) / 10.8}cqw;font-weight:${style.source.fontWeight};letter-spacing:${(style.source.letterSpacing || 0) / 10.8}cqw;color:${style.source.color};line-height:1.2;overflow-wrap:anywhere;max-width:100%}
  .bar{position:absolute;left:0;right:0;bottom:0;height:${barHeight}cqw;background:${box};display:flex;align-items:center;padding:0 6cqw;font-weight:700}
  </style>${imageSlotHead(slots.on)}</head><body><main data-design="quote-card" data-adaptive-frame>
  <div class="photo"${slideSlotAttrs(slots, "image", "Gambar utama", !input.imageUrl)}>${input.imageUrl ? `<img src="${esc(input.imageUrl)}" alt="Visual utama">` : slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : '<span class="missing">Pilih gambar</span>'}</div>
  ${fade > 0 ? '<div class="fade" aria-hidden="true"></div>' : ""}
  ${logos}
  <section class="quote">
  <div class="mark" aria-hidden="true">&#8220;</div>
  <h1>${formatEditorialText(input.headline ?? "")}</h1>
  ${source ? `<p class="source">${esc(source)}</p>` : ""}
  </section>
  ${footer ? `<div class="bar">${footer}</div>` : ""}
  </main><script>(async()=>{try{await document.fonts.ready;const box=document.querySelector('.quote'),title=document.querySelector('h1');if(${style.headline.autoFit}){let size=parseFloat(getComputedStyle(title).fontSize);const min=26*document.querySelector('main').clientWidth/1080;while(box.scrollHeight>box.clientHeight+1&&size>min){size=Math.max(min,size-1);title.style.fontSize=size+'px';}}}finally{document.body.dataset.layoutReady='true';}})();</script>${editorialHighlightScript(style)}</body></html>`);
}
