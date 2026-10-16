import { editorialFooterHtml } from "./editorial-footer";
import { renderCategoryBadges } from "./category-badges";
import type { TemplateDefinition } from "./index";
import { editorialHighlightScript, editorialDecorationCss, editorialFontCss, EDITORIAL_FONT_OPTIONS, resolveEditorialStyles, type EditorialStyleOverrides } from "./editorial-style";
import { escapeEditorialText, formatEditorialText } from "./editorial-designs";
import { EMPTY_BRAND, primaryLogoName, type WorkspaceBrand } from "./brand";
import { imageSlotHead, imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";

/** Classic White — Kartu Fakta: gambar atas, headline, lalu 2–4 baris fakta singkat. */
export const MOKULTUR_FACT_CARD_IMAGES: TemplateDefinition = {
  id: "tmpl_mokultur_fact_card_images",
  slug: "mokultur-fact-card-images",
  name: "Kartu Fakta",
  type: "carousel",
  renderer: "html",
  dimensions: { width: 1080, height: 1350 },
  slideTypes: {
    cover: {
      type: "cover",
      name: "Kartu Fakta",
      description: "Classic White dengan tabel fakta singkat di bawah headline.",
      defaultContent: {
        // Empty: the badge falls back to the workspace brand's category.
        badge: "",
        title: "Judul berita",
        facts: "Judul: \nStudio: \nTayang: ",
        source: "",
        image: "",
      },
      fields: [
        { key: "badge", label: "Kategori", type: "text", default: "" },
        { key: "title", label: "Headline", type: "textarea", required: true },
        { key: "facts", label: "Fakta (satu baris: Label: Isi)", type: "textarea" },
        { key: "source", label: "Sumber / Copyright", type: "text" },
        { key: "image", label: "Gambar utama", type: "asset", required: true },
      ],
    },
  },
};

export interface FactRow { label: string; value: string }

/** "Label: Isi" per baris → maksimal 4 baris yang punya isi. */
export function parseFactRows(value: unknown): FactRow[] {
  return String(value ?? "")
    .split(/\r?\n/)
    .map((line) => {
      const index = line.indexOf(":");
      return index === -1
        ? { label: "", value: line.trim() }
        : { label: line.slice(0, index).trim(), value: line.slice(index + 1).trim() };
    })
    .filter((row) => row.value.length > 0)
    .slice(0, 4);
}

export interface MokulturFactCardInput {
  highlight?: string;
  headline?: string;
  facts?: string;
  source?: string;
  imageUrl?: string;
  cropX?: number;
  cropY?: number;
  logoUrl?: string;
  footerUrl?: string;
  /** The workspace brand (logo name, handles, default category). */
  brand?: WorkspaceBrand;
  style?: EditorialStyleOverrides | Record<string, any>;
  /** Origin of /fonts-cors/google/ (editorialFontCss); empty = the page's own, renderers pass RENDER_ASSET_ORIGIN. */
  fontOrigin?: string;
  /** Editor preview only: mark the image slots (image-slots.ts); renders leave it off. */
  imageSlots?: boolean;
  /** The slide whose slots the preview marks. */
  slideId?: string;
}

const crop = (value?: number) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(100, Math.max(0, number)) : 50;
};

export function renderMokulturFactCardHtml(input: MokulturFactCardInput): string {
  const esc = escapeEditorialText;
  // Classic White's styles, but the card keeps its own 32 px media corners (Classic White uses 24).
  const styles = resolveEditorialStyles({ ...input.style, mediaRadius: (input.style as Record<string, any> | undefined)?.mediaRadius ?? 32 }, "classic");
  const font = (id: string) => EDITORIAL_FONT_OPTIONS.find((f) => f.id === id)?.value || EDITORIAL_FONT_OPTIONS[0].value;
  const rows = parseFactRows(input.facts);
  const headline = input.headline?.trim() || "Judul berita";
  const brand = input.brand || EMPTY_BRAND;
  const defaultCategory = brand.category.toUpperCase();
  const highlight = input.highlight?.trim() || defaultCategory;
  const source = input.source?.trim() || "";
  // Headline mengecil bila baris fakta banyak, supaya tetap satu kanvas.
  const baseSize = styles.headline.fontSize || 58;
  const headlineSize = !styles.headline.autoFit ? baseSize : rows.length >= 4 ? Math.min(baseSize, 50) : rows.length === 3 ? Math.min(baseSize, 54) : baseSize;
  const logo = input.logoUrl ? esc(input.logoUrl) : "";
  // Editor preview: the media box (and a custom footer) are image slots.
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const media = input.imageUrl
    ? `<img src="${esc(input.imageUrl)}" alt="" style="object-position:${crop(input.cropX)}% ${crop(input.cropY)}%">`
    : slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : `<div class="missing">Pilih gambar utama</div>`;
  const factMarkup = rows.length
    ? `<dl class="facts">${rows.map((row) => `<div class="fact">${row.label ? `<dt>${esc(row.label)}</dt>` : ""}<dd>${esc(row.value)}</dd></div>`).join("")}</dl>`
    : "";
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${editorialFontCss(input.fontOrigin)}*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{font-family:Arial,Helvetica,sans-serif;background:${styles.backgroundColor || "#FFFFFF"};color:#050505;container-type:inline-size}
  main{position:relative;width:100%;aspect-ratio:1080/1350;overflow:hidden;background:${styles.backgroundColor || "#FFFFFF"};display:flex;flex-direction:column}
  .media{position:relative;flex:0 0 52cqw;margin:5.2cqw 5.2cqw 0;border-radius:${(styles.mediaRadius ?? 24) / 10.8}cqw;overflow:hidden;background:#101010}
  .media img{width:100%;height:100%;object-fit:${styles.mediaFit};display:block}
  .missing{display:grid;place-items:center;height:100%;color:#9aa0a6;font-size:2.4cqw}
  .logo{position:absolute;${styles.logoPosition === "right" ? "right:3cqw" : styles.logoPosition === "center" ? "left:50%;translate:-50% 0" : "left:3cqw"};top:3cqw;transform:scale(${styles.logoScale});transform-origin:${styles.logoPosition} top;height:6cqw;padding:1cqw 1.6cqw;background:rgba(255,255,255,.92);border-radius:1.2cqw;display:flex;align-items:center}
  .logo img{height:100%;object-fit:contain}
  .copy{flex:1 1 auto;min-height:0;display:flex;flex-direction:column;padding:3.6cqw 7cqw 3cqw}
  .badge{align-self:flex-start;background:${styles.category.backgroundColor};color:${styles.category.color};font-family:${font(styles.category.fontFamily)};font-size:${(styles.category.fontSize || 22) / 10.8}cqw;font-weight:${styles.category.fontWeight};padding:.5cqw 1.3cqw;border-radius:.6cqw;text-transform:uppercase;letter-spacing:.02em;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  h1{margin:2.2cqw 0 0;font-family:${font(styles.headline.fontFamily)};font-size:${headlineSize / 10.8}cqw;line-height:${styles.headline.lineHeight};letter-spacing:${styles.headline.letterSpacing / 10.8}cqw;font-weight:${styles.headline.fontWeight};color:${styles.headline.color};text-align:${styles.headline.textAlign};overflow-wrap:anywhere}
  h1 strong{font-weight:900}
  .facts{margin:3cqw 0 0;display:grid;border-top:.28cqw solid #050505}
  .fact{display:grid;grid-template-columns:30% 1fr;gap:2cqw;align-items:baseline;padding:1.35cqw 0;border-bottom:.14cqw solid #d9d9d9}
  dt{font-family:${font(styles.category.fontFamily)};font-size:1.85cqw;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:#6b6b6b}
  dd{margin:0;font-family:${font(styles.headline.fontFamily)};font-size:2.6cqw;font-weight:700;line-height:1.2;color:#050505;overflow-wrap:anywhere}
  .fact:not(:has(dt)){grid-template-columns:1fr}
  .source{margin-top:1.8cqw;font-family:${font(styles.source.fontFamily)};font-size:${(styles.source.fontSize || 16) / 10.8}cqw;font-weight:${styles.source.fontWeight};text-align:${styles.source.textAlign};color:${styles.source.color};overflow-wrap:anywhere}
  .footer{margin-top:auto;width:100%}
  ${editorialDecorationCss(styles, ".badge")}
  </style>${imageSlotHead(slots.on)}</head><body><main>
    <div class="media"${slideSlotAttrs(slots, "image", "Gambar utama", !input.imageUrl)}>${media}${styles.logoVisible && logo ? `<div class="logo"><img src="${logo}" alt="${esc(primaryLogoName(brand))}"></div>` : ""}</div>
    <section class="copy">
      <div class="editorial-category-row">${renderCategoryBadges(highlight, defaultCategory, "badge")}</div>
      <h1>${formatEditorialText(headline)}</h1>
      ${factMarkup}
      ${source ? `<div class="source">${esc(source)}</div>` : ""}
      <div class="footer">${editorialFooterHtml(styles, { brand: input.brand, footerUrl: input.footerUrl, logoUrl: input.logoUrl, slots }, 2.8)}</div>
    </section>
  </main><script>document.fonts.ready.then(()=>document.body.dataset.layoutReady="true")</script>${editorialHighlightScript(styles)}</body></html>`;
}
