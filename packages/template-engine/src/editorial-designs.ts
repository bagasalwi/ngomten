import { editorialFooterHtml } from "./editorial-footer";
import { renderCategoryBadges } from "./category-badges";
/** Browser-safe compositions shared by image capture, Reels overlays and editors. */
import { getBuiltInTemplateDefaults } from "./template-defaults";
import { defaultRankingContent } from "./ranking-list";
import { BINCANG_TEMPLATES, isReelsCoverTemplate } from "./bincang-templates";
import { STIKER_TEMPLATES } from "./stiker-templates";
import { CLEAN_TEMPLATES } from "./clean-templates";
import { CAHAYA_TEMPLATES, type CahayaPanorama } from "./cahaya-templates";
import { ARCADE_TEMPLATES } from "./arcade-templates";
export type EditorialDesign = "classic" | "spotlight" | "news-new" | "fact-card" | "cinema" | "notes" | "news-poster" | "single-image" | "quote-card" | "tweet-card" | "bincang" | "stiker" | "clean" | "cahaya" | "arcade" | "ranking-list" | "layers" | "pop-culture-spotlight" | "culture-collage";
export interface ImageDesignDefinition {
  id: string;
  name: string;
  design: "classic" | "spotlight" | "news-new" | "fact-card" | "cinema" | "notes" | "news-poster" | "single-image" | "quote-card" | "tweet-card" | "bincang" | "stiker" | "clean" | "cahaya" | "arcade" | "ranking-list";
  allowedModes: readonly ("single" | "carousel")[];
  maxSingleSources: number;
}
export const IMAGE_DESIGNS: readonly ImageDesignDefinition[] = [
  { id: "tmpl_single_image", name: "Single Image", design: "single-image", allowedModes: ["single"], maxSingleSources: 1 },
  // A quote in a bright box over a photo (quote-card.ts): the headline is the quote, the source its tag.
  { id: "tmpl_quote_card", name: "Kutipan", design: "quote-card", allowedModes: ["single"], maxSingleSources: 1 },
  // A post from X as its card (tweet-card.ts): its author, text, photo and counts, fetched from the link.
  { id: "tmpl_tweet_card", name: "Tweet", design: "tweet-card", allowedModes: ["single"], maxSingleSources: 1 },
  { id: "tmpl_news_poster_images", name: "News Poster", design: "news-poster", allowedModes: ["single", "carousel"], maxSingleSources: 1 },
  { id: "tmpl_classic_white_images", name: "Classic White", design: "classic", allowedModes: ["single", "carousel"], maxSingleSources: 1 },
  { id: "tmpl_spotlight_images", name: "Pop Culture Spotlight", design: "spotlight", allowedModes: ["single", "carousel"], maxSingleSources: 1 },
  { id: "tmpl_news_new_images", name: "News New", design: "news-new", allowedModes: ["single"], maxSingleSources: 3 },
  { id: "tmpl_fact_card_images", name: "Kartu Fakta", design: "fact-card", allowedModes: ["single", "carousel"], maxSingleSources: 1 },
  // One still per row (ranking-list.ts): up to eight rows in the 9:16 story format.
  { id: "tmpl_ranking_list_images", name: "Ranking List", design: "ranking-list", allowedModes: ["single"], maxSingleSources: 8 },
  { id: "tmpl_cinema_images", name: "Cinema", design: "cinema", allowedModes: ["single", "carousel"], maxSingleSources: 1 },
  { id: "tmpl_notes_images", name: "Editorial Notes", design: "notes", allowedModes: ["single", "carousel"], maxSingleSources: 1 },
  { id: "tmpl_carousel_editorial_v1", name: "Editorial V1", design: "spotlight", allowedModes: ["carousel"], maxSingleSources: 1 },
  // Bincang's 3:4 designs (bincang.ts); the layout is each template's nkLayout.
  ...BINCANG_TEMPLATES.map((template) => ({ id: template.id, name: template.name, design: "bincang" as const, allowedModes: template.modes, maxSingleSources: 1 })),
  // The Stiker kit's 3:4 designs (stiker.ts); the layout is each template's mkLayout.
  ...STIKER_TEMPLATES.map((template) => ({ id: template.id, name: template.name, design: "stiker" as const, allowedModes: template.modes, maxSingleSources: 1 })),
  // Kutipan + Gambar and Judul Foto (clean.ts): the layout is each template's cleanLayout.
  ...CLEAN_TEMPLATES.map((template) => ({ id: template.id, name: template.name, design: "clean" as const, allowedModes: template.modes, maxSingleSources: 2 })),
  // Cahaya (cahaya.ts, chLayout) and Arcade (arcade.ts, arLayout): 3:4 designs.
  ...CAHAYA_TEMPLATES.map((template) => ({ id: template.id, name: template.name, design: "cahaya" as const, allowedModes: template.modes, maxSingleSources: template.layout === "duafoto" ? 2 : 1 })),
  ...ARCADE_TEMPLATES.map((template) => ({ id: template.id, name: template.name, design: "arcade" as const, allowedModes: template.modes, maxSingleSources: template.layout === "versus" ? 2 : 1 })),
];
/** Templates that easy mode can start from: any image design that renders a single image. */
// Reels covers (9:16) are made in the Reels editor's cover picker, not as image posts.
export const EASY_IMAGE_TEMPLATES = IMAGE_DESIGNS.filter((definition) => definition.allowedModes.includes("single") && !isReelsCoverTemplate(definition.id));
export function easyImageTemplate(id: unknown): ImageDesignDefinition | undefined {
  return EASY_IMAGE_TEMPLATES.find((definition) => definition.id === id);
}
/** Empty cover for easy mode: the template's placeholder until the five fields are filled. */
export function easyCoverContent(design: ImageDesignDefinition["design"] | "layers", author = ""): Record<string, unknown> {
  // The ranking list keeps its rows in the cover content; it starts with the sample list.
  if (design === "ranking-list") return defaultRankingContent() as unknown as Record<string, unknown>;
  return {
    // Bincang's labels default per layout (Kabar kultur, Fakta, Nostalgia…) while the badge is empty.
    badge: ["bincang", "stiker", "clean", "cahaya", "arcade"].includes(design) ? "" : "BERITA", title: "", subtitle: "", source: "", image: "", cropX: 50, cropY: 50,
    ...(design === "single-image" ? { author, bylinePrefix: "Oleh" } : {}),
  };
}
export const POP_CULTURE_REELS = [
  { id: "pop-culture-spotlight", name: "Pop Culture Spotlight", desc: "Video besar, panel editorial gelap, dan foto inset lingkaran." },
  { id: "culture-collage", name: "Culture Collage", desc: "Kanvas kuning, bingkai media bertumpuk, dan strip judul hitam." },
] as const;
export function isPopCultureReel(value: string): value is "pop-culture-spotlight" | "culture-collage" {
  return value === "pop-culture-spotlight" || value === "culture-collage";
}
export function editorialOutputDefaults(slug?: string): Record<string, unknown> {
  return getBuiltInTemplateDefaults(slug);
}
export function imageDesignForTemplate(id?: string): ImageDesignDefinition["design"] | "layers" | undefined {
  // Builder designs are not in IMAGE_DESIGNS (each one is listed from the workspace's own templates).
  if (id === "tmpl_layers") return "layers";
  return IMAGE_DESIGNS.find(d => d.id === id)?.design;
}
export function resolveEditorialAsset<T extends { id: string; type: string; storageKey: string }>(reference: string | undefined, owned: T[]): T | undefined {
  if (!reference) return undefined;
  const asset = owned.find(a => a.id === reference || `/api/storage/${a.storageKey}` === reference);
  if (!asset || asset.type !== "image") throw new Error("Gambar tidak ditemukan dalam aset konten ini. Pilih ulang gambar.");
  return asset;
}
export interface EditorialRect { x: number; y: number; width: number; height: number }
const rect = (x: number, y: number, width: number, height: number): EditorialRect => ({ x, y, width, height });
export function getEditorialLayout(design: EditorialDesign, inset = false) {
  const reel = isPopCultureReel(design);
  const collage = design === "culture-collage";
  const white = design === "classic";
  return {
    width: 1080, height: reel ? 1920 : 1350,
    background: white ? "#ffffff" : collage ? "#F1FF32" : "#1a1a24",
    foreground: white || collage ? "#000000" : "#faf4e3",
    media: white ? rect(49, 533, 982, 700) : collage ? rect(64, 330, 880, inset ? 850 : 960) : rect(0, 0, 1080, reel ? 1120 : 865),
    headline: white ? rect(50, 207, 980, 298) : collage ? rect(64, 1340, 880, 290) : reel ? rect(72, 1295, 890, 315) : rect(96, 1000, 920, 215),
    logo: white ? rect(50, 62, 104, 38) : collage ? rect(64, 155, 170, 65) : rect(reel ? 72 : 96, reel ? 1170 : 915, 180, 58),
    badge: white ? rect(50, 143, 980, 36) : collage ? rect(540, 234, 404, 48) : rect(310, reel ? 1190 : 930, 640, 32),
    source: white ? rect(50, 1240, 980, 25) : rect(reel ? 72 : 66, reel ? 1645 : 1250, 890, 50),
    inset: collage ? rect(620, 980, 360, 320) : rect(70, reel ? 650 : 365, 390, 390),
    footer: rect(325, white ? 1280 : 1740, 430, 34),
  };
}
export function editorialVideoFilter(design: "pop-culture-spotlight" | "culture-collage", inset: boolean, cropX = 50, cropY = 50): string {
  const l = getEditorialLayout(design, inset);
  const m = l.media;
  const fraction = (n: number) => Number.isFinite(Number(n)) ? Math.min(100, Math.max(0, Number(n))) / 100 : 0.5;
  return [
    `color=c=0x${l.background.slice(1)}:s=1080x1920:r=30[bg]`,
    `[0:v]scale=${m.width}:${m.height}:force_original_aspect_ratio=increase,crop=${m.width}:${m.height}:(iw-ow)*${fraction(cropX)}:(ih-oh)*${fraction(cropY)}[scaled]`,
    `[bg][scaled]overlay=${m.x}:${m.y}:shortest=1[comp]`,
    `[comp][1:v]overlay=0:0[out]`,
  ].join(";");
}
export function escapeEditorialText(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
export function formatEditorialText(value: unknown): string {
  return escapeEditorialText(value).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*]+)\*/g, "<em>$1</em>").replace(/\r?\n/g, "<br>");
}

export function adaptiveImageLayoutScript(): string {
  return `<script>(()=>{const done=()=>document.body.dataset.layoutReady="true";const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(()=>resolve()));(async()=>{try{await document.fonts.ready;const frame=document.querySelector("[data-adaptive-frame]");const canvas=document.querySelector("[data-adaptive-canvas]");const media=frame?.querySelector("[data-adaptive-media]");const copy=frame?.querySelector("[data-adaptive-copy]");const headline=copy?.querySelector("[data-adaptive-headline]");if(!frame||!canvas||!media||!copy||!headline)return;for(let i=0;i<30&&canvas.clientWidth===0;i++)await nextFrame();const scale=(canvas.clientWidth||1080)/1080;const maximum=Number(frame.getAttribute("data-media-max"));const minimum=Number(frame.getAttribute("data-media-min"));const minimumFont=(Number(frame.getAttribute("data-headline-min"))||28)*scale;const maximumFont=parseFloat(getComputedStyle(headline).fontSize);const setMedia=value=>frame.style.setProperty("--adaptive-media-height",Math.round(value*scale)+"px");setMedia(maximum);await nextFrame();let overflow=Math.max(0,copy.scrollHeight-copy.clientHeight);if(overflow>0){setMedia(Math.max(minimum,maximum-Math.ceil(overflow/scale)));await nextFrame();}overflow=Math.max(0,copy.scrollHeight-copy.clientHeight);if(overflow>0&&headline.dataset.autoFit!=="false"&&maximumFont>minimumFont){let low=minimumFont;let high=maximumFont;let best=minimumFont;while(high-low>=.5){const candidate=(low+high)/2;headline.style.fontSize=candidate+"px";await nextFrame();if(copy.scrollHeight<=copy.clientHeight+1){best=candidate;low=candidate+.25;}else{high=candidate-.25;}}headline.style.fontSize=best+"px";}}catch(error){console.warn("Adaptive image layout failed",error);}finally{done();}})();})();</script>`;
}

export function adaptiveReelHeadlineScript(): string {
  return `<script>(()=>{const fit=async()=>{const headline=document.querySelector("[data-adaptive-reel-headline]");if(!headline||headline.dataset.autoFit!=="true")return;try{await document.fonts.ready;const canvas=document.querySelector("main");const width=canvas?.clientWidth||1080;const minimum=Math.max(18,width*(Number(headline.dataset.headlineMin)||34)/1080);let size=parseFloat(getComputedStyle(headline).fontSize);for(let i=0;i<48&&headline.scrollHeight>headline.clientHeight+1&&size>minimum;i++){size=Math.max(minimum,size*.94);headline.style.fontSize=size+"px";await new Promise(resolve=>requestAnimationFrame(resolve));}}finally{document.body.dataset.layoutReady="true";}};fit();})();</script>`;
}
import { editorialHighlightScript, editorialDecorationCss, editorialFontCss, EDITORIAL_FONT_OPTIONS, resolveEditorialStyles, resolveEmphasisWeight, type EditorialStyleOverrides, fontStackOf } from "./editorial-style";
import { EMPTY_BRAND, brandHandleLine, brandLogos, isDarkSurface, primaryLogoName, type WorkspaceBrand } from "./brand";
import { imageSlotAddRow, imageSlotHead, imageSlotPlaceholder, slideSlotAddButton, slideSlotAttrs, type SlideSlots } from "./image-slots";

export interface EditorialInput {
  design: EditorialDesign;
  slideType?: string;
  headline?: string; category?: string; summary?: string; source?: string; facts?: string;
  imageUrl?: string; secondaryImageUrl?: string; tertiaryImageUrl?: string; quaternaryImageUrl?: string; videoUrl?: string;
  /**
   * The workspace brand's main logo and social footer image, resolved by the caller (URLs in
   * the browser, data URIs in the renderer); empty or missing leaves them out.
   */
  logoUrl?: string; footerUrl?: string;
  /** The workspace brand: logo names, handles and default texts. Missing = an empty brand. */
  brand?: WorkspaceBrand;
  /** Byline name ("Oleh <author>"); empty hides the byline. */
  author?: string; bylinePrefix?: string;
  /** The brand's second logo, for the double-logo option. */
  logoAltUrl?: string;
  cropX?: number; cropY?: number; secondaryCropX?: number; secondaryCropY?: number; tertiaryCropX?: number; tertiaryCropY?: number; quaternaryCropX?: number; quaternaryCropY?: number;
  style?: EditorialStyleOverrides | Record<string, any>;
  /** Transparent primary media window for FFmpeg compositing. */
  /** Classic: one photo, two side by side or stacked, or a second photo in a circle. */
  mediaLayout?: MediaLayout;
  circlePosition?: CirclePosition;
  overlay?: boolean | string;
  /** Origin of /fonts-cors/google/ (editorialFontCss); empty = the page's own, renderers pass RENDER_ASSET_ORIGIN. */
  fontOrigin?: string;
  /** Designs that read the whole slide content (ranking-list: rows, value options). */
  content?: Record<string, any>;
  /** Ranking list: resolved still and title-logo URL per stored row. */
  rowImageUrls?: Array<string | undefined>;
  rowLogoUrls?: Array<string | undefined>;
  /**
   * Editor preview only: mark the slide's image slots (`slides.<slideId>.image`, …, see
   * image-slots.ts) and show placeholders in the empty ones. Renders and exports leave it off.
   */
  imageSlots?: boolean;
  /** The slide whose slots the preview marks (slot ids `slides.<slideId>.<key>`). */
  /** Template builder designs: the page design this slide shows (empty = the first). */
  layerPage?: string;
  slideId?: string;
  /** 1-based slide position and the slide count (Bincang carousel numbers). */
  slideNumber?: number; slideCount?: number;
  /** Cahaya and Arcade: what a page takes from its carousel (pageContext). */
  itemNumber?: number; itemCount?: number; panorama?: CahayaPanorama;
  /** Bincang carousel foto items: the page's photo arrangement (atas, penuh, dua). */
  nkPhoto?: string;
  /** A quote or closing page made from the layout gallery (drawn as a page layout, see image-slide.ts). */
  pageLayout?: boolean;
}

export type MediaLayout = "single" | "split-x" | "split-y" | "circle";
export type CirclePosition = "top-right" | "bottom-right" | "bottom-left";
export const MEDIA_LAYOUTS: readonly MediaLayout[] = ["single", "split-x", "split-y", "circle"];
export function mediaLayoutOf(value: unknown): MediaLayout {
  return MEDIA_LAYOUTS.includes(value as MediaLayout) ? value as MediaLayout : "single";
}
export function circlePositionOf(value: unknown): CirclePosition {
  return value === "top-right" || value === "bottom-left" ? value : "bottom-right";
}

export function renderFullImageHtml(input: Pick<EditorialInput, "imageUrl" | "cropX" | "cropY" | "headline" | "source" | "fontOrigin" | "imageSlots" | "slideId" | "brand" | "logoUrl" | "logoAltUrl" | "footerUrl"> & { overlay?: unknown; style?: Record<string, any>; showLogo?: boolean; showFooter?: boolean }): string {
  const esc = escapeEditorialText;
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const crop = (n?: number) => Number.isFinite(Number(n)) ? Math.min(100, Math.max(0, Number(n))) : 50;
  const overlay = ["headline", "credit", "headline-credit"].includes(String(input.overlay)) ? String(input.overlay) : "none";
  const styles = resolveEditorialStyles(input.style, "spotlight");
  const fontFamily = fontStackOf(styles.headline.fontFamily);
  const showHeadline = overlay === "headline" || overlay === "headline-credit";
  const showCredit = overlay === "credit" || overlay === "headline-credit";
  // Optional brand on the photo (off unless the page asks): logos top left, footer at the bottom.
  const logos = input.showLogo ? brandLogos({ brand: input.brand || EMPTY_BRAND, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, styles.logoVariant) : [];
  const logoMarkup = logos.length ? `<div class="fx-logo">${logos.map((logo) => `<img src="${esc(logo.src)}" alt="${esc(logo.alt)}">`).join("")}</div>` : "";
  const footerStyles = { ...styles, footerType: styles.footerType === "none" ? "official-socials" as const : styles.footerType };
  const footerMarkup = input.showFooter ? `<div class="fx-footer">${editorialFooterHtml(footerStyles, { brand: input.brand, footerUrl: input.footerUrl, logoUrl: input.logoUrl, slots }, 2.7, "#FFFFFF")}</div>` : "";
  const brandCss = `${logoMarkup ? ".fx-logo{position:absolute;left:4.63cqw;top:5.5cqw;height:3.5cqw;display:flex;gap:2.3cqw;align-items:center;filter:drop-shadow(0 .2cqw .6cqw rgba(0,0,0,.5))}.frame .fx-logo img{width:auto;max-width:26cqw;height:100%;object-fit:contain}" : ""}${footerMarkup ? ".fx-footer{position:absolute;left:4.63cqw;right:4.63cqw;bottom:3.5cqw;filter:drop-shadow(0 .2cqw .6cqw rgba(0,0,0,.6))}.frame .fx-footer img{width:auto;max-width:100%;height:auto;object-fit:contain}.copy{bottom:11%!important}.shade{height:52%}" : ""}`;
  const image = input.imageUrl
    ? `<img src="${esc(input.imageUrl)}" alt="Visual slide">`
    : slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : '<span class="missing">Pilih gambar</span>';
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
    ${editorialFontCss(input.fontOrigin)}
    *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{font-family:Arial,Helvetica,sans-serif;container-type:inline-size;background:#111}.frame{position:relative;width:100%;height:100%;aspect-ratio:1080/1350;overflow:hidden;background:#111}.frame img{width:100%;height:100%;display:block;object-fit:cover;object-position:${crop(input.cropX)}% ${crop(input.cropY)}%}.missing{display:grid;place-items:center;width:100%;height:100%;color:#fff;font-size:3cqw}.shade{position:absolute;inset:auto 0 0;height:43%;background:linear-gradient(transparent,rgba(0,0,0,.72))}.copy{position:absolute;right:6.5%;bottom:6%;left:6.5%;color:#fff;text-shadow:0 .2cqw .8cqw rgba(0,0,0,.6)}.headline{margin:0;font-family:${fontFamily};font-size:${(styles.headline.fontSize || 55) / 10.8}cqw;line-height:${styles.headline.lineHeight};font-weight:${styles.headline.fontWeight};color:${styles.headline.color};text-align:${styles.headline.textAlign};letter-spacing:${styles.headline.letterSpacing / 10.8}cqw;overflow-wrap:anywhere}.credit{width:100%;margin:1.5cqw 0 0;font-size:${(styles.source.fontSize || 21.6) / 10.8}cqw;font-weight:${styles.source.fontWeight};color:${styles.source.color};text-align:${styles.source.textAlign};letter-spacing:.04em}.copy--credit{display:flex;justify-content:flex-end}.copy--credit .credit{margin:0}${editorialDecorationCss(styles, ".badge", ".badge span", true)}${brandCss}</style>${imageSlotHead(slots.on)}</head><body><main class="frame"${slideSlotAttrs(slots, "image", "Gambar penuh", !input.imageUrl)}>${image}${overlay !== "none" ? '<div class="shade"></div>' : ""}${overlay !== "none" ? `<div class="copy ${showCredit && !showHeadline ? "copy--credit" : ""}">${showHeadline ? `<h1 class="headline">${formatEditorialText(input.headline || "")}</h1>` : ""}${showCredit ? `<p class="credit">${esc(input.source || "")}</p>` : ""}</div>` : ""}${logoMarkup}${footerMarkup}</main>${editorialHighlightScript(styles)}</body></html>`;
}
export function renderEditorialHtml(input: EditorialInput): string {
  const l = getEditorialLayout(input.design, Boolean(input.secondaryImageUrl));
  const styles = resolveEditorialStyles(input.style, input.design);
  const white = input.design === "classic";
  const collage = input.design === "culture-collage";
  const reel = isPopCultureReel(input.design);
  const pos = (r: EditorialRect) => `left:${r.x / 10.8}%;top:${r.y / l.height * 100}%;width:${r.width / 10.8}%;height:${r.height / l.height * 100}%`;
  const esc = escapeEditorialText;
  const crop = (n?: number) => Number.isFinite(Number(n)) ? Math.min(100, Math.max(0, Number(n))) : 50;
  // Image slots (editor preview of the image designs; the reels keep their own editors).
  const slots: SlideSlots = { on: input.imageSlots === true && !reel, slideId: input.slideId };
  const image = input.videoUrl
    ? `<video src="${esc(input.videoUrl)}" controls playsinline loop></video>`
    : input.imageUrl ? `<img src="${esc(input.imageUrl)}" alt="Visual berita">` : input.overlay ? "" : slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : '<span class="missing">Pilih gambar atau video</span>';
  const headline = input.headline || "Judul berita";
  const base = white ? 68 : collage ? 66 : reel ? 66 : 59;
  const automaticSize = Math.max(34, Math.min(base, base * Math.sqrt((white ? 155 : reel ? 135 : 120) / Math.max(1, headline.length))));
  const headlineSize = reel && styles.headline.autoFit ? Math.min(styles.headline.fontSize || base, automaticSize) : styles.headline.fontSize || base;
  const fontFamily = (id: string) => fontStackOf(id);
  const cssColor = (value: string) => value || "transparent";
  const textAlign = (value: string) => value || "left";
  const logoPosition = styles.logoPosition === "right" ? "right center" : styles.logoPosition === "center" ? "center center" : "left center";
  const logoBoxPosition = styles.logoPosition === "right" ? "left:auto;right:4.63cqw" : styles.logoPosition === "center" ? "left:41.665cqw;right:auto" : "left:4.63cqw;right:auto";
  const badges = renderCategoryBadges(input.category, white ? "Kultur" : "Pop culture");
  const workspaceBrand = input.brand || EMPTY_BRAND;
  // The brand's main logo, or nothing when the workspace has none.
  const logoImg = input.logoUrl ? `<img src="${esc(input.logoUrl)}" alt="${esc(primaryLogoName(workspaceBrand))}">` : "";
  const showLogo = styles.logoVisible && Boolean(logoImg);

  if (!reel) {
    const variantId = String((input.style as Record<string, any> | undefined)?.variantId || "classic");
    const classicMediaMax = variantId === "headline-first" ? 397 : variantId === "photo-focus" ? 556 : variantId === "editorial-summary" ? 357 : 700;
    const mediaMax = white ? classicMediaMax : 865;
    const mediaMin = Math.round(mediaMax * 0.7);
    const textFirst = white && (variantId === "classic" || variantId === "headline-first");
    const rawStyle = (input.style || {}) as Record<string, any>;
    // Classic: with **marked** words the rest of the headline is regular (the marked part carries
    // the weight), unless a headline weight was picked. Without markup it stays fully bold.
    const weightPicked = rawStyle.headline?.fontWeight !== undefined || rawStyle.headlineWeight !== undefined;
    const headlineWeight = white && !weightPicked && /\*\*[^*]+\*\*/.test(headline) ? 400 : styles.headline.fontWeight;
    // Classic header: the brand logo(s) on one side, the carousel icon on the other (carousels only).
    const headerLogos = white && styles.logoVisible ? brandLogos({ brand: workspaceBrand, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, styles.logoVariant, "", isDarkSurface(styles.backgroundColor)) : [];
    const headerLogoHeight = headerLogos.length > 1 ? 34 : 38;
    const headerLogoSide = styles.logoPosition === "right" ? "right:4.63cqw" : styles.logoPosition === "center" ? "left:0;right:0;justify-content:center" : "left:4.63cqw";
    const headerLogoMarkup = headerLogos.length ? `<div class="header-logo logo" style="${headerLogoSide}">${headerLogos.map((logo) => `<img src="${esc(logo.src)}" alt="${esc(logo.alt)}">`).join("")}</div>` : "";
    const carouselIcon = white && styles.carouselIcon && rawStyle.imageMode !== "single"
      ? `<svg class="carousel-icon" style="${styles.logoPosition === "right" ? "left:4.63cqw" : "right:4.63cqw"}" viewBox="0 0 46 30" aria-hidden="true"><rect x="0" y="4.5" width="10.5" height="21" rx="3"/><rect x="13" y="0" width="20" height="30" rx="3.5"/><rect x="35.5" y="4.5" width="10.5" height="21" rx="3"/></svg>`
      : "";
    const summary = input.summary ? `<p class="summary">${esc(input.summary)}</p>` : "";
    const source = input.source ? `<div class="source">${esc(input.source)}</div>` : "";
    const brand = white
      ? ""
      : `${showLogo ? `<div class="logo">${logoImg}</div>` : ""}`;
    const copy = `<section class="copy" data-adaptive-copy>${brand}<div class="badge editorial-category-row">${badges}</div><h1 class="headline" data-adaptive-headline data-auto-fit="${styles.headline.autoFit}"><span>${formatEditorialText(headline)}</span></h1>${source}${summary}</section>`;
    // Spotlight's optional inset: its own slot, or a "+ Foto inset" button where it would sit.
    const insetSlot = input.design === "spotlight";
    const inset = input.secondaryImageUrl
      ? `<div class="inset"${insetSlot ? slideSlotAttrs(slots, "secondaryImage", "Foto inset", false) : ""}><img src="${esc(input.secondaryImageUrl)}" alt="Foto inset"></div>`
      : insetSlot ? imageSlotAddRow(slideSlotAddButton(slots, "secondaryImage", "Foto inset"), "left:6.5%;bottom:7%") : "";
    // Classic: the photo area holds one photo, two (side by side or stacked), or a second in a circle.
    // Spotlight splits its photo area too (its circle is the inset it already has).
    const requested = mediaLayoutOf(input.mediaLayout);
    const layout: MediaLayout = white ? requested : input.design === "spotlight" && (requested === "split-x" || requested === "split-y") ? requested : "single";
    const panel = (url: string | undefined, key: "image" | "secondaryImage", label: string, cx?: number, cy?: number) => url
      ? `<div class="media-panel"${slideSlotAttrs(slots, key, label, false)}><img src="${esc(url)}" alt="${esc(label)}" style="object-position:${crop(cx)}% ${crop(cy)}%"></div>`
      : `<div class="media-panel media-panel--empty"${slideSlotAttrs(slots, key, label, true)}>${slots.on ? imageSlotPlaceholder(true, "inset:0") : '<span class="missing">Pilih foto</span>'}</div>`;
    const circlePos = circlePositionOf(input.circlePosition);
    const circle = layout !== "circle" ? ""
      : input.secondaryImageUrl
        ? `<div class="inset inset--${circlePos}"${slideSlotAttrs(slots, "secondaryImage", "Foto bulat", false)}><img src="${esc(input.secondaryImageUrl)}" alt="Foto bulat"></div>`
        : slots.on ? `<div class="inset inset--${circlePos} inset--empty"${slideSlotAttrs(slots, "secondaryImage", "Foto bulat", true)}>${imageSlotPlaceholder(true, "inset:0")}</div>` : "";
    const media = layout === "split-x" || layout === "split-y"
      ? `<div class="media media--${layout}" data-adaptive-media>${panel(input.imageUrl, "image", "Foto 1", input.cropX, input.cropY)}${panel(input.secondaryImageUrl, "secondaryImage", "Foto 2", input.secondaryCropX, input.secondaryCropY)}</div>`
      : `<div class="media" data-adaptive-media${slideSlotAttrs(slots, "image", "Gambar utama", !input.imageUrl)}>${image}${inset}${circle}</div>`;
    return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
    ${editorialFontCss(input.fontOrigin)}*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{font-family:Arial,Helvetica,sans-serif;container-type:inline-size}main{position:relative;width:100%;height:auto;aspect-ratio:1080/1350;overflow:hidden;color:${l.foreground};background:${styles.backgroundColor || l.background}}
    .adaptive-frame{position:absolute;display:flex;flex-direction:column;overflow:hidden;--adaptive-media-height:${mediaMax / 10.8}cqw}.media{position:relative;flex:0 0 var(--adaptive-media-height);height:var(--adaptive-media-height);min-height:0;overflow:hidden;display:flex;align-items:center;justify-content:center;${white ? "border:.185cqw solid #000;" : ""}border-radius:${(styles.mediaRadius ?? (white ? 32 : 0)) / 10.8}cqw;}.media>img,.media>video{width:100%;height:100%;display:block;object-fit:${styles.mediaFit};object-position:${crop(input.cropX)}% ${crop(input.cropY)}%}.missing{font-size:2.22cqw}.copy{min-height:0;flex:1 1 auto;display:flex;flex-direction:column;align-items:${white ? "stretch" : "flex-start"};justify-content:flex-start;gap:${white ? 12 / 10.8 : 14 / 10.8}cqw;overflow:hidden;${white ? "" : "padding:4.63cqw 8.89cqw 3.15cqw;"}}.copy>*{flex:none}
    .logo{width:16.67cqw;height:5.37cqw;display:flex;align-items:center;justify-content:flex-start;transform:scale(${styles.logoScale});transform-origin:${logoPosition}}.logo img{width:100%;height:100%;object-fit:contain;object-position:${logoPosition}}.badge{display:flex;gap:.93cqw;align-items:center;max-width:100%;font-family:${fontFamily(styles.category.fontFamily)};font-size:${(styles.category.fontSize || (white ? 24 : 21)) / 10.8}cqw;font-weight:${styles.category.fontWeight};text-align:${textAlign(styles.category.textAlign)};justify-content:${styles.category.textAlign === "right" ? "flex-end" : styles.category.textAlign === "center" ? "center" : "flex-start"};font-style:italic}.badge span{background:${cssColor(styles.category.backgroundColor)};color:${cssColor(styles.category.color)};padding:.37cqw .93cqw;border-radius:.56cqw;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}.headline{width:100%;margin:0;font-family:${fontFamily(styles.headline.fontFamily)};font-size:${headlineSize / 10.8}cqw;line-height:${styles.headline.lineHeight};letter-spacing:${styles.headline.letterSpacing / 10.8}cqw;font-weight:${headlineWeight};text-align:${textAlign(styles.headline.textAlign)};color:${cssColor(styles.headline.color)};overflow-wrap:anywhere}.headline strong{font-weight:${white ? resolveEmphasisWeight(headlineWeight, styles.headline.emphasisWeight) : 800}${white ? `;letter-spacing:${(styles.headline.letterSpacing - 0.7) / 10.8}cqw` : ""}}.source{width:100%;font-family:${fontFamily(styles.source.fontFamily)};font-size:${(styles.source.fontSize || (white ? 16 : 21)) / 10.8}cqw;line-height:1.25;letter-spacing:${(styles.source.letterSpacing || 0) / 10.8}cqw;font-weight:${styles.source.fontWeight};text-align:${textAlign(styles.source.textAlign)};color:${cssColor(styles.source.color)};overflow-wrap:anywhere}.summary{width:100%;margin:0;font-family:${fontFamily(styles.summary.fontFamily)};font-size:${(styles.summary.fontSize || 24) / 10.8}cqw;line-height:${styles.summary.lineHeight};font-weight:${styles.summary.fontWeight};color:${styles.summary.color};text-align:${styles.summary.textAlign};overflow-wrap:anywhere}.inset{position:absolute;left:6.5%;bottom:7%;width:36%;aspect-ratio:1;overflow:hidden;border:.46cqw solid #faf4e3;border-radius:50%}.inset img{width:100%;height:100%;object-fit:cover;object-position:${crop(input.secondaryCropX)}% ${crop(input.secondaryCropY)}%}${layout !== "single" ? `.media--split-x,.media--split-y{display:grid;align-items:stretch;justify-content:stretch}.media--split-x{grid-template-columns:1fr 1fr}.media--split-y{grid-template-rows:1fr 1fr}.media-panel{position:relative;min-width:0;min-height:0;overflow:hidden;display:flex;align-items:center;justify-content:center}.media-panel img{width:100%;height:100%;display:block;object-fit:cover}.media--split-x .media-panel+.media-panel{border-left:.185cqw solid #000}.media--split-y .media-panel+.media-panel{border-top:.185cqw solid #000}.inset--bottom-right{left:auto;right:5%;bottom:7%;width:32%}.inset--top-right{left:auto;right:5%;top:7%;bottom:auto;width:32%}.inset--bottom-left{left:5%;bottom:7%;width:32%}.inset--empty{background:rgba(0,0,0,.25)}` : ""}
    ${white ? `.adaptive-frame{left:4.63cqw;right:4.63cqw;top:13.24cqw;bottom:10.83cqw}.copy{${textFirst ? "order:1" : "order:2"}}.media{${textFirst ? "order:2;margin-top:2.59cqw" : "order:1;margin-bottom:2.59cqw"}}.header-logo.logo{position:absolute;top:${(62 + (38 - headerLogoHeight) / 2) / 10.8}cqw;width:auto;height:${headerLogoHeight / 10.8}cqw;gap:2.31cqw;transform:scale(${styles.logoScale});transform-origin:${logoPosition}}.header-logo.logo img{width:auto;max-width:26cqw;height:100%;object-fit:contain}.footer img{width:100%;height:100%;object-fit:contain}.carousel-icon{position:absolute;top:6.3cqw;width:4.26cqw;height:2.78cqw;fill:${cssColor(styles.headline.color)}}.footer{position:absolute;left:30.09cqw;top:118.52cqw;width:39.81cqw;height:3.15cqw}` : `.adaptive-frame{inset:0}.copy{order:2}.copy .logo{position:absolute;top:5.74cqw;${logoBoxPosition}}.media{order:1}`}
    ${editorialDecorationCss(styles, ".badge", ".badge span", true)}</style>${imageSlotHead(slots.on)}</head><body><main data-adaptive-canvas data-design="${esc(input.design)}">
    ${headerLogoMarkup}${carouselIcon}
    <div class="adaptive-frame" data-adaptive-frame data-media-max="${mediaMax}" data-media-min="${mediaMin}" data-headline-min="28">${textFirst ? `${copy}${media}` : `${media}${copy}`}</div>
    ${white ? `<div class="footer" style="left:4.63cqw;right:4.63cqw;width:auto;height:auto">${editorialFooterHtml(styles, { brand: input.brand, footerUrl: input.footerUrl, logoUrl: input.logoUrl, slots }, 2.7, styles.source.color)}</div>` : ""}
    </main>${adaptiveImageLayoutScript()}${editorialHighlightScript(styles)}</body></html>`;
  }

  const logoWidth = 180;
  const logoX = styles.logoPosition === "right" ? 1080 - 72 - logoWidth : styles.logoPosition === "center" ? (1080 - logoWidth) / 2 : 72;
  const reelLogo = rect(logoX, 62, logoWidth, 58);
  const reelBadge = rect(72, 1158, 890, 38);
  const summary = input.summary?.trim() || "";
  const reelHeadline = rect(72, 1218, 890, summary ? 300 : 350);
  const reelSummary = rect(72, 1528, 890, 78);
  const reelSource = rect(72, 1620, 890, 46);
  const summaryMarkup = summary ? `<p class="box summary" style="${pos(reelSummary)}">${esc(summary)}</p>` : "";

  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${editorialFontCss(input.fontOrigin)}*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{font-family:Arial,Helvetica,sans-serif;container-type:inline-size}main{position:relative;width:100%;aspect-ratio:1080/${l.height};color:${l.foreground};background:${input.overlay ? "transparent" : l.background}}
  .box{position:absolute}.media{overflow:hidden;display:flex;align-items:center;justify-content:center;${white ? 'border:0.18cqw solid #000;border-radius:3cqw;' : collage ? 'border:0.5cqw solid #000;' : ''}}
  .media img,.media video{width:100%;height:100%;object-fit:${styles.mediaFit};object-position:${crop(input.cropX)}% ${crop(input.cropY)}%}.missing{font-size:2.2cqw}
  .logo img,.footer img{width:100%;height:100%;object-fit:contain;object-position:${logoPosition}}.badge{display:flex;gap:1cqw;align-items:center;overflow:hidden;font-family:${fontFamily(styles.category.fontFamily)};font-size:${styles.category.fontSize ? styles.category.fontSize / 10.8 : (white ? 2.4 : 2.1)}cqw;font-weight:${styles.category.fontWeight};text-align:${textAlign(styles.category.textAlign)};justify-content:${styles.category.textAlign === "right" ? "flex-end" : styles.category.textAlign === "center" ? "center" : "flex-start"};font-style:italic}.badge span{background:${cssColor(styles.category.backgroundColor)};color:${cssColor(styles.category.color)};padding:.25cqw .8cqw;border-radius:.55cqw;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
  .headline{margin:0;font-family:${fontFamily(styles.headline.fontFamily)};font-size:${headlineSize / 10.8}cqw;line-height:${styles.headline.lineHeight};letter-spacing:${styles.headline.letterSpacing / 10.8}cqw;font-weight:${styles.headline.fontWeight};text-align:${textAlign(styles.headline.textAlign)};color:${cssColor(styles.headline.color)};overflow:hidden;overflow-wrap:anywhere}.headline strong{font-weight:800}.headline span{${collage ? `background:${cssColor(styles.headline.backgroundColor || "#000000")};color:${cssColor(styles.headline.color)};box-decoration-break:clone;-webkit-box-decoration-break:clone;padding:0 .8cqw;` : ""}}
  .source{font-family:${fontFamily(styles.source.fontFamily)};font-size:${styles.source.fontSize ? styles.source.fontSize / 10.8 : (white ? 1.55 : 2.1)}cqw;line-height:1.2;letter-spacing:${(styles.source.letterSpacing || 0) / 10.8}cqw;font-weight:${styles.source.fontWeight};text-align:${textAlign(styles.source.textAlign)};color:${cssColor(styles.source.color)};overflow:hidden;overflow-wrap:anywhere}.summary{margin:0;font-family:${fontFamily(styles.source.fontFamily)};font-size:2.04cqw;line-height:1.35;font-weight:${styles.source.fontWeight};text-align:${textAlign(styles.source.textAlign)};color:${cssColor(styles.source.color)};overflow:hidden;overflow-wrap:anywhere}.inset{position:absolute;overflow:hidden;border:${collage ? '.6cqw solid #000' : '.5cqw solid #faf4e3'};border-radius:${collage ? '0' : '50%'};${collage ? 'box-shadow:1.2cqw 1.2cqw 0 #000;' : ''}}.inset img{width:100%;height:100%;object-fit:cover;object-position:${crop(input.secondaryCropX)}% ${crop(input.secondaryCropY)}%}
  ${editorialDecorationCss(styles, ".badge", ".badge span", true)}</style></head><body><main>
  ${input.overlay ? `<div class="box" style="inset:0;background:${styles.backgroundColor || l.background};clip-path:polygon(0% 0%,0% 100%,100% 100%,100% 0%,0% 0%,${l.media.x / 10.8}% ${l.media.y / l.height * 100}%,${(l.media.x + l.media.width) / 10.8}% ${l.media.y / l.height * 100}%,${(l.media.x + l.media.width) / 10.8}% ${(l.media.y + l.media.height) / l.height * 100}%,${l.media.x / 10.8}% ${(l.media.y + l.media.height) / l.height * 100}%,${l.media.x / 10.8}% ${l.media.y / l.height * 100}%)"></div>` : ''}
  <div class="box media" style="${pos(l.media)}">${image}</div>
  ${input.secondaryImageUrl ? `<div class="inset" style="${pos(l.inset)}"><img src="${esc(input.secondaryImageUrl)}" alt="Photo inset"></div>` : ''}
  ${showLogo ? `<div class="box logo" style="${pos(reelLogo)};transform:scale(${styles.logoScale});transform-origin:${logoPosition}">${logoImg}</div>` : ""}
  <div class="box badge editorial-category-row" style="${pos(reelBadge)}">${badges}</div>
  <h1 class="box headline" data-adaptive-reel-headline data-auto-fit="${styles.headline.autoFit}" data-headline-min="24" style="${pos(reelHeadline)}"><span>${formatEditorialText(headline)}</span></h1>
  ${summaryMarkup}
  <div class="box source" style="${pos(reelSource)}">${esc(input.source)}</div>
  ${white && input.footerUrl ? `<div class="box footer" style="${pos(l.footer)}"><img src="${esc(input.footerUrl)}" alt="${esc(brandHandleLine(workspaceBrand))}"></div>` : ''}
  </main>${adaptiveReelHeadlineScript()}${editorialHighlightScript(styles)}</body></html>`;
}
