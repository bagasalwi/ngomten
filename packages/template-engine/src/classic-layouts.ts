/**
 * Classic White page layouts beyond cover / text + photo / full image: two photos, a 2×2 grid,
 * a photo with a caption, a quote, a text page and a closing page. They share Classic's header
 * (logos, carousel icon), footer, palette and type, so a carousel reads as one piece.
 */
import { EDITORIAL_FONT_OPTIONS, editorialDecorationCss, editorialFontCss, editorialHighlightScript, resolveEditorialStyles, resolveEmphasisWeight, fontStackOf } from "./editorial-style";
import { editorialFooterHtml } from "./editorial-footer";
import { EMPTY_BRAND, brandLogos, isDarkSurface, type WorkspaceBrand } from "./brand";
import { renderCategoryBadges } from "./category-badges";
import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { imageSlotHead, imageSlotPlaceholder, slideSlotAttrs, type SlideSlotKey, type SlideSlots } from "./image-slots";

export const CLASSIC_PAGE_TYPES = ["twoImage", "grid4", "imageCaption", "quote", "textOnly", "closing"] as const;
export type ClassicPageType = (typeof CLASSIC_PAGE_TYPES)[number];
export const isClassicPageType = (value: unknown): value is ClassicPageType => CLASSIC_PAGE_TYPES.includes(value as ClassicPageType);

/** Designs whose carousels offer these pages; each draws them in its own palette and type. */
export const PAGE_LAYOUT_DESIGNS = ["classic", "spotlight", "cinema", "notes", "news-poster", "single-image"] as const;

export interface ClassicPageInput {
  /** The carousel's design (palette and type defaults); Classic when left out. */
  design?: string;
  slideType: ClassicPageType;
  content: Record<string, any>;
  images: { primary?: string; secondary?: string; tertiary?: string; quaternary?: string };
  style?: Record<string, any>;
  logoUrl?: string;
  logoAltUrl?: string;
  footerUrl?: string;
  brand?: WorkspaceBrand;
  fontOrigin?: string;
  imageSlots?: boolean;
  slideId?: string;
}

const SLOT_KEYS: SlideSlotKey[] = ["image", "secondaryImage", "tertiaryImage", "quaternaryImage"];
const CROP_PREFIX: Record<string, string> = { image: "crop", secondaryImage: "secondaryCrop", tertiaryImage: "tertiaryCrop", quaternaryImage: "quaternaryCrop" };
const crop = (value: unknown) => Number.isFinite(Number(value)) ? Math.min(100, Math.max(0, Number(value))) : 50;
const text = (value: unknown) => (value === undefined || value === null ? "" : String(value));
const cq = (px: number) => `${(px / 10.8).toFixed(3)}cqw`;

/** "- point" lines become a list; other lines are paragraphs. */
function bodyHtml(value: string): string {
  const lines = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return "";
  const out: string[] = [];
  let list: string[] = [];
  const flush = () => { if (list.length) { out.push(`<ul>${list.map((item) => `<li>${formatEditorialText(item)}</li>`).join("")}</ul>`); list = []; } };
  for (const line of lines) {
    if (/^[-•*]\s+/.test(line)) list.push(line.replace(/^[-•*]\s+/, ""));
    else { flush(); out.push(`<p>${formatEditorialText(line)}</p>`); }
  }
  flush();
  return out.join("");
}

export function renderClassicPageHtml(input: ClassicPageInput): string {
  const c = input.content || {};
  const type = input.slideType;
  const design = input.design || "classic";
  const styles = resolveEditorialStyles(input.style, design);
  // Light designs frame photos with a thin black line; dark ones let the photo sit on the page.
  const light = ["classic", "notes", "news-poster"].includes(design);
  const raw = (input.style || {}) as Record<string, any>;
  const brand = input.brand || EMPTY_BRAND;
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const font = (id: string) => fontStackOf(id);
  const urls: Record<string, string | undefined> = { image: input.images.primary, secondaryImage: input.images.secondary, tertiaryImage: input.images.tertiary, quaternaryImage: input.images.quaternary };

  const photo = (key: SlideSlotKey, label: string, extraClass = "") => {
    const url = urls[key];
    const prefix = CROP_PREFIX[key];
    return url
      ? `<div class="photo ${extraClass}"${slideSlotAttrs(slots, key, label, false)}><img src="${esc(url)}" alt="${esc(label)}" style="object-position:${crop(c[`${prefix}X`])}% ${crop(c[`${prefix}Y`])}%"></div>`
      : `<div class="photo photo--empty ${extraClass}"${slideSlotAttrs(slots, key, label, true)}>${slots.on ? imageSlotPlaceholder(true, "inset:0") : '<span class="missing">Pilih foto</span>'}</div>`;
  };

  // Header and footer follow the page's own switches (logo, footer type), like the other pages.
  const onDark = isDarkSurface(styles.backgroundColor);
  const headerLogos = styles.logoVisible ? brandLogos({ brand, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, styles.logoVariant, "", onDark) : [];
  const logoHeight = headerLogos.length > 1 ? 34 : 38;
  const logoSide = styles.logoPosition === "right" ? "right:4.63cqw" : styles.logoPosition === "center" ? "left:0;right:0;justify-content:center" : "left:4.63cqw";
  const header = type === "closing" ? "" : `${headerLogos.length ? `<div class="header-logo" style="${logoSide}">${headerLogos.map((logo) => `<img src="${esc(logo.src)}" alt="${esc(logo.alt)}">`).join("")}</div>` : ""}${styles.carouselIcon && raw.imageMode !== "single" ? `<svg class="carousel-icon" style="${styles.logoPosition === "right" ? "left:4.63cqw" : "right:4.63cqw"}" viewBox="0 0 46 30" aria-hidden="true"><rect x="0" y="4.5" width="10.5" height="21" rx="3"/><rect x="13" y="0" width="20" height="30" rx="3.5"/><rect x="35.5" y="4.5" width="10.5" height="21" rx="3"/></svg>` : ""}`;
  const footer = `<div class="footer">${editorialFooterHtml(styles, { brand: input.brand, footerUrl: input.footerUrl, logoUrl: input.logoUrl, slots }, 2.7, styles.source.color)}</div>`;

  const heading = text(c.heading);
  const badge = text(c.badge) ? `<div class="badge editorial-category-row">${renderCategoryBadges(c.badge, "Kultur")}</div>` : "";
  const source = text(c.source) ? `<div class="source">${esc(c.source)}</div>` : "";
  const headlineSize = (fallback: number) => styles.headline.fontSize || fallback;
  const title = (fallback: number, value = heading) => value ? `<h1 class="headline" style="font-size:${cq(headlineSize(fallback))}"><span>${formatEditorialText(value)}</span></h1>` : "";

  let body = "";
  if (type === "twoImage") {
    body = `${badge}${title(48)}<div class="photos photos--two">${photo("image", "Foto 1")}${photo("secondaryImage", "Foto 2")}</div>${source}`;
  } else if (type === "grid4") {
    body = `${badge}${title(44)}<div class="photos photos--grid">${SLOT_KEYS.map((key, index) => photo(key, `Foto ${index + 1}`)).join("")}</div>${source}`;
  } else if (type === "imageCaption") {
    const caption = text(c.body);
    body = `<div class="photos photos--one">${photo("image", "Foto")}</div>${title(40)}${caption ? `<div class="caption">${bodyHtml(caption)}</div>` : ""}${source}`;
  } else if (type === "quote") {
    const quote = text(c.quote);
    const who = [text(c.author), text(c.note)].filter(Boolean).join(" · ");
    body = `<div class="quote">${urls.image || slots.on ? photo("image", "Foto pembicara", "photo--avatar") : ""}<div class="quote-mark" aria-hidden="true">“</div><blockquote class="headline" style="font-size:${cq(headlineSize(60))}"><span>${formatEditorialText(quote || "Tulis kutipan di sini")}</span></blockquote>${who ? `<div class="quote-who">${esc(who)}</div>` : ""}</div>${source}`;
  } else if (type === "textOnly") {
    body = `${badge}${title(60)}<div class="caption caption--long">${bodyHtml(text(c.body))}</div>${source}`;
  } else {
    const cta = text(c.cta) || "Ikuti untuk kabar berikutnya";
    const handle = text(c.handle);
    const logos = brandLogos({ brand, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, styles.logoVariant, "", onDark);
    body = `<div class="closing">${styles.logoVisible && logos.length ? `<div class="closing-logo">${logos.map((logo) => `<img src="${esc(logo.src)}" alt="${esc(logo.alt)}">`).join("")}</div>` : ""}<h1 class="headline" style="font-size:${cq(headlineSize(64))}"><span>${formatEditorialText(cta)}</span></h1>${handle ? `<div class="closing-handle">${esc(handle)}</div>` : ""}</div>`;
  }

  const fg = styles.headline.color;
  const radius = cq(Math.min(styles.mediaRadius ?? 32, 32));
  const headlineWeight = styles.headline.fontWeight;
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${editorialFontCss(input.fontOrigin)}*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{font-family:Arial,Helvetica,sans-serif;container-type:inline-size}
  main{position:relative;width:100%;aspect-ratio:1080/1350;overflow:hidden;color:${fg};background:${styles.backgroundColor || "#ffffff"}}
  .header-logo{position:absolute;top:${cq(62 + (38 - logoHeight) / 2)};height:${cq(logoHeight)};display:flex;align-items:center;gap:2.31cqw;transform:scale(${styles.logoScale})}.header-logo img{width:auto;max-width:26cqw;height:100%;object-fit:contain}
  .carousel-icon{position:absolute;top:6.3cqw;width:4.26cqw;height:2.78cqw;fill:${fg}}
  .page{position:absolute;left:4.63cqw;right:4.63cqw;top:13.24cqw;bottom:10.83cqw;display:flex;flex-direction:column;gap:${cq(18)};overflow:hidden}.page>*{flex:none}
  .badge{display:flex;gap:.93cqw;align-items:center;font-family:${font(styles.category.fontFamily)};font-size:${cq(styles.category.fontSize || 24)};font-weight:${styles.category.fontWeight};font-style:italic}.badge span{background:${styles.category.backgroundColor || "transparent"};color:${styles.category.color};padding:.37cqw .93cqw;border-radius:.56cqw;white-space:nowrap}
  .headline{margin:0;font-family:${font(styles.headline.fontFamily)};line-height:${styles.headline.lineHeight};letter-spacing:${styles.headline.letterSpacing / 10.8}cqw;font-weight:${headlineWeight};text-align:${styles.headline.textAlign};color:${fg};overflow-wrap:anywhere}.headline strong{font-weight:${resolveEmphasisWeight(headlineWeight, styles.headline.emphasisWeight)}}
  .photos{flex:1 1 auto;min-height:0;display:grid;gap:${cq(12)}}.photos--two{grid-template-rows:1fr 1fr}.photos--grid{grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}.photos--one{grid-template-rows:1fr}
  .photo{position:relative;min-width:0;min-height:0;overflow:hidden;border:${light ? ".185cqw solid #000" : "0"};border-radius:${radius};display:flex;align-items:center;justify-content:center;background:${light ? "#f1f1f1" : "#202530"}}.photo img{width:100%;height:100%;display:block;object-fit:${styles.mediaFit}}.missing{font-size:2.2cqw;color:${light ? "#666" : "#aaa"}}
  .caption{font-family:${font(styles.summary.fontFamily)};font-size:${cq(styles.summary.fontSize || 28)};line-height:${styles.summary.lineHeight};font-weight:${styles.summary.fontWeight};color:${styles.summary.color};text-align:${styles.summary.textAlign};overflow:hidden}.caption p{margin:0 0 .8em}.caption p:last-child{margin-bottom:0}.caption ul{margin:0;padding-left:1.2em}.caption li{margin:0 0 .5em}.caption--long{flex:1 1 auto;min-height:0;font-size:${cq(styles.summary.fontSize || 38)}}
  .source{font-family:${font(styles.source.fontFamily)};font-size:${cq(styles.source.fontSize || 16)};font-weight:${styles.source.fontWeight};color:${styles.source.color};text-align:${styles.source.textAlign}}
  .quote{flex:1 1 auto;display:flex;flex-direction:column;justify-content:center;gap:${cq(20)}}.quote-mark{font-family:Georgia,serif;font-size:22cqw;line-height:.6;height:9cqw;color:${styles.headline.emphasisColor}}.quote-who{font-family:${font(styles.source.fontFamily)};font-size:${cq(28)};font-weight:600;color:${styles.source.color}}.photo--avatar{width:22cqw;height:22cqw;flex:none;border-radius:50%}
  .closing{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${cq(36)};padding:0 9cqw;text-align:center}.closing .headline{text-align:center}.closing-logo{display:flex;gap:3cqw;align-items:center;height:${cq(110)}}.closing-logo img{height:100%;width:auto;max-width:40cqw;object-fit:contain}.closing-handle{font-family:${font(styles.source.fontFamily)};font-size:${cq(32)};font-weight:600;color:${styles.source.color}}
  .footer{position:absolute;left:4.63cqw;right:4.63cqw;top:118.52cqw}.footer img{max-width:100%;object-fit:contain}
  ${editorialDecorationCss(styles, ".badge", ".badge span", true)}</style>${imageSlotHead(slots.on)}</head><body><main data-design="${esc(design)}" data-page="${type}">${header}<div class="page">${body}</div>${footer}</main><script>document.body.dataset.layoutReady="true"</script>${editorialHighlightScript(styles)}</body></html>`;
}
