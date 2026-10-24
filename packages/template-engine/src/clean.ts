import { IMAGE_BASE_SLIDE_TYPES, MOKULTUR_WHITE_IMAGES } from "./classic-white";
import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { PLUS_JAKARTA_SANS_FONT_FACE } from "./fonts/plus-jakarta-sans";
import { imageSlotAddRow, imageSlotHead, imageSlotPlaceholder, slideSlotAddButton, slideSlotAttrs, type SlideSlotKey, type SlideSlots } from "./image-slots";
import { EMPTY_BRAND, brandLogos, type WorkspaceBrand } from "./brand";
import { designOverrideCss, elementOffset, mediaSizeOf } from "./design-overrides";
import { editorialFontCss } from "./editorial-style";

/**
 * The clean templates (see clean-templates.ts): Kutipan + Gambar and Judul Foto, 4:5, Plus Jakarta
 * Sans, the workspace's logo top left. Every page of a carousel takes its template's layout; the
 * title is the slide's headline (slideEditorialCopy), the second text its summary.
 *
 * Kutipan + Gambar: white page, the quote between curly marks (normal weight, **phrases** extra
 * bold), then one picture or two side by side in a thin ink frame, an optional caption and credit.
 * Judul Foto: the photo over the top 2/3 fading into black, the credit at its lower right, a lead
 * line and a very large headline (a **word** in the brand highlight colour).
 *
 * Everything can be changed from the editor (design-overrides.ts): the optional category tag, every
 * text's font, size, weight, colour and alignment, the page colour, the logo (which, size, side,
 * hidden), the picture's size, frame, corners and fade, and where each element sits.
 */
export * from "./clean-templates";
import { CLEAN_TEMPLATES, cleanLayoutFor, type CleanLayout } from "./clean-templates";

/** Registry entries (templateRegistry): 4:5 like the other feed posts. */
export const CLEAN_TEMPLATE_DEFINITIONS = CLEAN_TEMPLATES.map((template) => ({
  ...MOKULTUR_WHITE_IMAGES,
  id: template.id,
  slug: template.slug,
  name: template.name,
  dimensions: { width: 1080, height: 1350 },
  // No category on these pages: new pages start without the "KULTUR" seed.
  slideTypes: Object.fromEntries(Object.entries(IMAGE_BASE_SLIDE_TYPES).map(([key, type]) => [key, { ...type, defaultContent: { ...(type.defaultContent || {}), ...("badge" in (type.defaultContent || {}) ? { badge: "" } : {}) } }])) as typeof IMAGE_BASE_SLIDE_TYPES,
}));

export interface CleanInput {
  layout?: CleanLayout;
  templateId?: string;
  headline?: string;
  summary?: string;
  /** The optional category, a tag above the text. */
  badge?: string;
  source?: string;
  imageUrl?: string;
  cropX?: number;
  cropY?: number;
  secondaryImageUrl?: string;
  secondaryCropX?: number;
  secondaryCropY?: number;
  style?: Record<string, any>;
  imageSlots?: boolean;
  slideId?: string;
  logoUrl?: string;
  logoAltUrl?: string;
  brand?: WorkspaceBrand;
  fontOrigin?: string;
}

// Sizes are px on the 1080-wide canvas; the document scales with its width (cqw).
const u = (px: number) => `${+(px / 10.8).toFixed(4)}cqw`;
/** Text and picture sizes shrink together (--k) when a long text would overflow the page. */
const t = (px: number) => `calc(var(--k, 1) * ${+(px / 10.8).toFixed(4)}cqw)`;
const crop = (value?: number) => (Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50);
const hex = (value: unknown) => (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : null);
const num = (value: unknown, min: number, max: number, fallback: number) => (Number.isFinite(Number(value)) && value !== null && value !== "" ? Math.max(min, Math.min(max, Number(value))) : fallback);

/** What the editor's controls change here (and the text parts, through designOverrideCss). */
const SELECTORS = {
  headline: ".quote,.judul", summary: ".caption,.lead", source: ".credit,.credit-line", category: ".tag",
  logo: ".logos", text: ".fitbox", media: ".pics,.pic--top,.fade",
} as const;

export function renderCleanHtml(input: CleanInput): string {
  const style = input.style || {};
  const layout: CleanLayout = style.cleanLayout === "judul-foto" || style.cleanLayout === "kutipan" ? style.cleanLayout : cleanLayoutFor(input.templateId) || "kutipan";
  const judul = layout === "judul-foto";
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const headline = (input.headline || "").trim();
  const summary = (input.summary || "").trim();
  const source = (input.source || "").trim();
  const badge = style.categoryVisible === false ? "" : (input.badge || "").trim();
  const brand = input.brand || EMPTY_BRAND;
  const highlight = /^#[0-9a-f]{6}$/i.test(String(brand.highlight || "")) ? brand.highlight : "#F1FF32";
  const logoShown = style.logoVisible !== false && style.logoVariant !== "none";
  const logos = logoShown ? brandLogos({ brand, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, style.logoVariant || "mokultur")
    .map((logo) => `<img src="${esc(logo.src)}" alt="${esc(logo.alt)}">`).join("") : "";

  // Page, logo and picture choices (the design's own values when the page style has none).
  const background = hex(style.backgroundColor);
  const logoScale = num(style.logoScale, 0.4, 1.8, 1);
  const logoPosition = ["center", "right"].includes(style.logoPosition) ? style.logoPosition : "left";
  const size = mediaSizeOf(style) / 100;
  const photoHeight = Math.round(900 * size);
  const pictureHeight = Math.round(560 * size);
  const fade = num(style.gradientStrength, 0, 100, 60);
  const fadeHeight = Math.round(410 * fade / 60);
  const frame = num(style.mediaBorder, 0, 20, 4);
  const frameColor = hex(style.headline?.color) || "#141414";
  const radius = num(style.mediaRadius, 0, 100, 0);
  const fit = style.mediaFit === "contain" ? "contain" : "cover";
  const tagAlign = ["center", "right"].includes(style.category?.textAlign) ? style.category.textAlign : "left";
  const tag = badge ? `<p class="tag-row" style="text-align:${tagAlign}"><span class="tag category">${esc(badge)}</span></p>` : "";

  const picture = (key: SlideSlotKey, url: string | undefined, x: number | undefined, y: number | undefined, label: string, cls = "") => url
    ? `<div class="pic photo ${cls}"${slideSlotAttrs(slots, key, label, false)}><img src="${esc(url)}" alt="" style="object-position:${crop(x)}% ${crop(y)}%"></div>`
    : `<div class="pic photo pic--empty ${cls}"${slideSlotAttrs(slots, key, label, true, key === "secondaryImage" ? { optional: true } : {})}>${slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : `<span>${label}</span>`}</div>`;

  let body: string;
  if (judul) {
    // The credit and the text follow the photo's bottom edge (900 px high by default).
    body = `<main class="clean clean-judul" data-design="clean">
      ${picture("image", input.imageUrl, input.cropX, input.cropY, "Foto utama", "pic--top")}
      ${fadeHeight > 0 ? `<div class="fade"></div>` : ""}
      ${logos ? `<div class="logos logos--judul">${logos}</div>` : ""}
      ${source ? `<p class="credit">${esc(source)}</p>` : ""}
      <div class="fitbox" style="left:${u(108)};right:${u(108)};top:${u(photoHeight - 240)};bottom:${u(140)};justify-content:flex-end"><div class="fit-inner">
        ${tag}
        ${summary ? `<p class="lead summary">${esc(summary)}</p>` : ""}
        <h1 class="judul" style="${summary ? `margin-top:${u(26)}` : ""}">${formatEditorialText(headline)}</h1>
      </div></div>
    </main>`;
  } else {
    // A quote reads between curly marks; the closing one sits raised and smaller, as in print.
    const quoted = /^[“"«]/.test(headline) ? formatEditorialText(headline) : `<span class="mark">“</span>${formatEditorialText(headline)}<span class="mark mark--close">”</span>`;
    const two = Boolean(input.secondaryImageUrl);
    // The second picture is optional: in the editor an empty one is a "+ Gambar 2" button, not a frame.
    const addSecond = !two && input.imageUrl ? imageSlotAddRow(slideSlotAddButton(slots, "secondaryImage", "Gambar 2"), "position:absolute;right:2%;bottom:3%;z-index:2") : "";
    const pictures = input.imageUrl || two || slots.on
      ? `<div class="pics${two ? " pics--two" : ""}" style="position:relative">${picture("image", input.imageUrl, input.cropX, input.cropY, "Gambar 1")}${two ? picture("secondaryImage", input.secondaryImageUrl, input.secondaryCropX, input.secondaryCropY, "Gambar 2") : ""}${addSecond}</div>`
      : "";
    body = `<main class="clean clean-kutipan" data-design="clean">
      ${logos ? `<div class="logos logos--kutipan">${logos}</div>` : ""}
      <div class="fitbox" style="left:${u(86)};right:${u(86)};top:${u(206)};bottom:${u(96)};justify-content:flex-start"><div class="fit-inner">
        ${tag}
        ${headline ? `<p class="quote headline">${quoted}</p>` : ""}
        ${pictures}
        ${summary ? `<p class="caption">${esc(summary)}</p>` : ""}
        ${source ? `<p class="credit-line source">${esc(source)}</p>` : ""}
      </div></div>
    </main>`;
  }

  const overrides = designOverrideCss(style, SELECTORS);
  const logoInset = judul ? 108 : 86;
  // The page's own choices, only where they differ from the design (so an untouched page is unchanged).
  const custom = [
    background ? `.clean-kutipan,.clean-judul{background:${background}}` : "",
    background && judul ? `.fade{background:linear-gradient(180deg,${background}00 0%,${background}B8 55%,${background} 100%)}` : "",
    logoScale !== 1 ? `.logos{height:${u(64 * logoScale)}!important;gap:${u(24 * logoScale)}}.logos img{max-width:${u(360 * logoScale)}}` : "",
    logoPosition !== "left" ? `.logos{left:${u(logoInset)}!important;right:${u(logoInset)};justify-content:${logoPosition === "center" ? "center" : "flex-end"}}` : "",
    size !== 1 ? (judul ? `.pic--top{height:${u(photoHeight)}}.credit{top:${u(photoHeight - 304)}}` : `.pic{height:${t(pictureHeight)}}`) : "",
    fadeHeight !== 410 && fadeHeight > 0 ? `.fade{top:${u(photoHeight + 10 - fadeHeight)};height:${u(fadeHeight)}}` : size !== 1 ? `.fade{top:${u(photoHeight - 400)}}` : "",
    frame !== 4 || hex(style.headline?.color) ? `.clean-kutipan .pic{border:${u(frame)} solid ${frameColor}}` : "",
    radius ? `.clean-kutipan .pic{border-radius:${u(radius)}}` : "",
    fit === "contain" ? `.pic img{object-fit:contain}` : "",
    // Moving the category, the credit or the pictures out of the text box must not clip them.
    (["category", "source", "media"] as const).some((part) => { const at = elementOffset(style, part); return at.x || at.y; }) ? `.fitbox{overflow:visible}` : "",
  ].filter(Boolean).join("\n");

  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${PLUS_JAKARTA_SANS_FONT_FACE}${overrides.editorialFonts ? editorialFontCss(input.fontOrigin) : ""}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:'Plus Jakarta Sans',Inter,Arial,sans-serif}
  main{position:relative;width:100%;aspect-ratio:1080/1350;overflow:hidden}
  h1,p{margin:0}
  .clean-kutipan{background:#FFFFFF;color:#141414}
  .clean-judul{background:#000000;color:#FFFFFF}
  .logos{position:absolute;display:flex;align-items:center;gap:${u(24)};z-index:3}
  .logos img{height:100%;width:auto;max-width:${u(360)};object-fit:contain}
  .logos--kutipan{left:${u(86)};top:${u(64)};height:${u(64)}}
  .logos--judul{left:${u(108)};top:${u(108)};height:${u(64)}}
  .fitbox{position:absolute;display:flex;flex-direction:column;overflow:hidden;z-index:2}
  .tag-row{margin:0 0 ${u(28)}}
  .tag{display:inline-block;padding:${u(8)} ${u(18)};background:${highlight};color:#141414;font-size:${u(24)};line-height:1.2;font-weight:800;letter-spacing:.1em;text-transform:uppercase;overflow-wrap:anywhere}
  .quote{font-size:${t(68)};line-height:1.2;font-weight:400;letter-spacing:-.025em;overflow-wrap:anywhere}
  .quote strong,.quote b{font-weight:800}.quote em{font-style:italic}
  .mark{font-weight:400}.mark--close{font-size:.62em;vertical-align:.55em;margin-left:.04em}
  .pics{display:grid;grid-template-columns:1fr;gap:${u(10)};margin-top:${t(56)}}
  .pics--two{grid-template-columns:1fr 1fr}
  .pic{position:relative;overflow:hidden;height:${t(560)};border:${u(4)} solid #141414;background:#E9E7E1;display:grid;place-items:center}
  .pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .pic--empty span{font-size:${u(26)};font-weight:700;color:#8A887F;letter-spacing:.08em;text-transform:uppercase}
  .caption{margin-top:${t(28)};font-size:${t(30)};line-height:1.35;font-weight:500;color:#5E5D55}
  .credit-line{margin-top:${t(12)};font-size:${u(22)};line-height:1.3;font-weight:500;color:#8A887F}
  .pic--top{position:absolute;left:0;right:0;top:0;height:${u(900)};border:0}
  .clean-judul .pic--empty{background:#2A2A2A}.clean-judul .pic--empty span{color:#777}
  .fade{position:absolute;left:0;right:0;top:${u(500)};height:${u(410)};background:linear-gradient(180deg,rgba(0,0,0,0) 0%,rgba(0,0,0,.72) 55%,#000 100%);z-index:1}
  .credit{position:absolute;right:${u(108)};top:${u(596)};max-width:${u(620)};font-size:${u(22)};line-height:1.3;font-weight:400;color:rgba(255,255,255,.55);text-align:right;z-index:2}
  .lead{font-size:${t(46)};line-height:1.25;font-weight:400;letter-spacing:-.02em;overflow-wrap:anywhere}
  .judul{font-size:${t(112)};line-height:1.04;font-weight:800;letter-spacing:-.035em;overflow-wrap:anywhere;text-wrap:balance}
  .judul strong,.judul b{font-weight:800;color:${highlight}}
  ${custom}
  ${overrides.css}
  </style>${imageSlotHead(slots.on)}</head><body>${body}
  <script>(async()=>{try{await document.fonts.ready;if(${style.headline?.autoFit !== false}){const boxes=[...document.querySelectorAll('.fitbox')];const over=()=>boxes.some(b=>{const i=b.firstElementChild;return i&&i.offsetHeight>b.clientHeight+1});let k=1;document.documentElement.style.removeProperty('--k');while(over()&&k>0.45){k=Math.round((k-0.03)*100)/100;document.documentElement.style.setProperty('--k',k);}}}finally{document.body.dataset.layoutReady='true';}})();</script></body></html>`;
}
