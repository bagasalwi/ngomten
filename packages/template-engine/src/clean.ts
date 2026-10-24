import { IMAGE_BASE_SLIDE_TYPES, MOKULTUR_WHITE_IMAGES } from "./classic-white";
import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { PLUS_JAKARTA_SANS_FONT_FACE } from "./fonts/plus-jakarta-sans";
import { imageSlotAddRow, imageSlotHead, imageSlotPlaceholder, slideSlotAddButton, slideSlotAttrs, type SlideSlotKey, type SlideSlots } from "./image-slots";
import { EMPTY_BRAND, brandLogos, type WorkspaceBrand } from "./brand";

/**
 * The clean templates (see clean-templates.ts): Kutipan + Gambar and Judul Foto, 4:5, Plus Jakarta
 * Sans, the workspace's logo top left. Every page of a carousel takes its template's layout; the
 * title is the slide's headline (slideEditorialCopy), the second text its summary.
 *
 * Kutipan + Gambar: white page, the quote between curly marks (normal weight, **phrases** extra
 * bold), then one picture or two side by side in a thin ink frame, an optional caption and credit.
 * Judul Foto: the photo over the top 2/3 fading into black, the credit at its lower right, a lead
 * line and a very large headline (a **word** in the brand highlight colour).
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
}

// Sizes are px on the 1080-wide canvas; the document scales with its width (cqw).
const u = (px: number) => `${+(px / 10.8).toFixed(4)}cqw`;
/** Text and picture sizes shrink together (--k) when a long text would overflow the page. */
const t = (px: number) => `calc(var(--k, 1) * ${+(px / 10.8).toFixed(4)}cqw)`;
const crop = (value?: number) => (Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50);

export function renderCleanHtml(input: CleanInput): string {
  const style = input.style || {};
  const layout: CleanLayout = style.cleanLayout === "judul-foto" || style.cleanLayout === "kutipan" ? style.cleanLayout : cleanLayoutFor(input.templateId) || "kutipan";
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const headline = (input.headline || "").trim();
  const summary = (input.summary || "").trim();
  const source = (input.source || "").trim();
  const brand = input.brand || EMPTY_BRAND;
  const logos = brandLogos({ brand, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, style.logoVariant || "mokultur")
    .map((logo) => `<img src="${esc(logo.src)}" alt="${esc(logo.alt)}">`).join("");
  const highlight = /^#[0-9a-f]{6}$/i.test(String(brand.highlight || "")) ? brand.highlight : "#F1FF32";

  const picture = (key: SlideSlotKey, url: string | undefined, x: number | undefined, y: number | undefined, label: string, cls = "") => url
    ? `<div class="pic ${cls}"${slideSlotAttrs(slots, key, label, false)}><img src="${esc(url)}" alt="" style="object-position:${crop(x)}% ${crop(y)}%"></div>`
    : `<div class="pic pic--empty ${cls}"${slideSlotAttrs(slots, key, label, true, key === "secondaryImage" ? { optional: true } : {})}>${slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : `<span>${label}</span>`}</div>`;

  let body: string;
  if (layout === "judul-foto") {
    body = `<main class="clean clean-judul" data-design="clean">
      ${picture("image", input.imageUrl, input.cropX, input.cropY, "Foto utama", "pic--top")}
      <div class="fade"></div>
      ${logos ? `<div class="logos logos--judul">${logos}</div>` : ""}
      ${source ? `<p class="credit">${esc(source)}</p>` : ""}
      <div class="fitbox" style="left:${u(108)};right:${u(108)};top:${u(660)};bottom:${u(140)};justify-content:flex-end"><div class="fit-inner">
        ${summary ? `<p class="lead">${esc(summary)}</p>` : ""}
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
        ${headline ? `<p class="quote">${quoted}</p>` : ""}
        ${pictures}
        ${summary ? `<p class="caption">${esc(summary)}</p>` : ""}
        ${source ? `<p class="credit-line">${esc(source)}</p>` : ""}
      </div></div>
    </main>`;
  }

  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${PLUS_JAKARTA_SANS_FONT_FACE}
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
  </style>${imageSlotHead(slots.on)}</head><body>${body}
  <script>(async()=>{try{await document.fonts.ready;if(${style.headline?.autoFit !== false}){const boxes=[...document.querySelectorAll('.fitbox')];const over=()=>boxes.some(b=>{const i=b.firstElementChild;return i&&i.offsetHeight>b.clientHeight+1});let k=1;document.documentElement.style.removeProperty('--k');while(over()&&k>0.45){k=Math.round((k-0.03)*100)/100;document.documentElement.style.setProperty('--k',k);}}}finally{document.body.dataset.layoutReady='true';}})();</script></body></html>`;
}
