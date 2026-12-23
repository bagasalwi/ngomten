import { IMAGE_BASE_SLIDE_TYPES, CLASSIC_WHITE_IMAGES } from "./classic-white";
import type { WorkspaceBrand } from "./brand";
import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { BINCANG_FONT_FACES } from "./fonts/bincang-fonts";
import { imageSlotHead, imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";
import { EXTRA_PAGE_SLIDE_TYPES } from "./extra-page-types";

/**
 * Bincang's own designs: 3:4 posts (1080 × 1440) with the workspace's initials in a speech
 * bubble or its name as a wordmark (bincangMark: "nk", "ngobrolin Kultur.") always in the top-left slot (80 px from
 * the edges, 72 px tall), a label or slide number in the top-right slot, Bricolage Grotesque
 * headlines where one **word** turns EB Garamond Italic (about 15% larger, in an accent colour),
 * Inter Tight for body text and three palettes (Sambal, Semangka, Senja).
 *
 * One renderer, six layouts: Kabar kultur (news photo), Kutipan, Hot take, Peringkat (top 5),
 * Versus and the 5-slide carousel (cover, numbered items, fakta seru, closing).
 * Fields: headline = the slide's title (cover/quote/closing copy as slideEditorialCopy reads it),
 * summary = its second text, badge = the label, source = the credit, image = the photo.
 * The Figma "foto" layouts (berita, fakta, dulu vs sekarang, carousel foto, Reels covers) are drawn
 * by bincang-foto.ts.
 */
export * from "./bincang-templates";
import { BINCANG_PALETTES, BINCANG_TEMPLATES, bincangMark, isBincangFotoLayout, isReelsCoverTemplate, titleFontCss, bincangLayoutFor, bincangTitlePx, resolveBincangStyle, type BincangLayout, type BincangPalette, type BincangStyle } from "./bincang-templates";
import { renderBincangFotoHtml } from "./bincang-foto";
import { stikerLayoutFor, stikerReelsCoverStyle, renderStikerHtml } from "./stiker";
import { CAHAYA_REELS_COVER_IDS, cahayaLayoutFor, renderCahayaHtml } from "./cahaya";
import { ARCADE_REELS_COVER_IDS, arcadeLayoutFor, renderArcadeHtml } from "./arcade";

/** Registry entries (templateRegistry): the canvas (3:4, Reels covers 9:16) sets the render size. */
export const BINCANG_TEMPLATE_DEFINITIONS = BINCANG_TEMPLATES.map((template) => ({
  ...CLASSIC_WHITE_IMAGES,
  id: template.id,
  slug: template.slug,
  name: template.name,
  dimensions: { ...template.dimensions },
  // Feed posts and carousels also add the extra pages ("Tambah halaman", bincang-pages.ts); Reels covers stay one page.
  slideTypes: template.layout.startsWith("reels-") ? IMAGE_BASE_SLIDE_TYPES : { ...IMAGE_BASE_SLIDE_TYPES, ...EXTRA_PAGE_SLIDE_TYPES },
}));

export interface BincangInput {
  /** The workspace name: the logo slot's wordmark and bubble (bincangMark). */
  brandName?: string;
  /** The workspace tagline (Brand → Identitas), the "KABAR …" label; default "KABAR TERKINI". */
  brandTagline?: string;
  layout: BincangLayout;
  slideType?: string;
  headline?: string;
  summary?: string;
  badge?: string;
  source?: string;
  imageUrl?: string;
  cropX?: number;
  cropY?: number;
  /** Foto layouts: the second photo (dulu vs sekarang, a two-photo carousel item). */
  secondaryImageUrl?: string;
  secondaryCropX?: number;
  secondaryCropY?: number;
  /** Carousel foto items: content.nkPhoto (atas, penuh, dua). */
  itemPhoto?: unknown;
  /** The page's own number in place of the automatic "01" (content.nkNumber). */
  numberText?: string;
  /** One more paragraph under the page's text (content.nkExtra). */
  extra?: string;
  /** 1-based position and count (carousel numbers and the "2/5" slot). */
  slideNumber?: number;
  slideCount?: number;
  style?: Record<string, any>;
  imageSlots?: boolean;
  slideId?: string;
}

// Sizes are px on the 1080-wide canvas; the document scales with its width (cqw).
const u = (px: number) => `${+(px / 10.8).toFixed(4)}cqw`;
/** Text sizes shrink together (--k) when a long text would overflow its page. */
const t = (px: number) => `calc(var(--k, 1) * ${+(px / 10.8).toFixed(4)}cqw)`;
const crop = (value?: number) => (Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50);

type Ground = "utama" | "arang" | "terang" | "sorot";

function logoHtml(p: BincangPalette, ground: Ground, variant: "ikon" | "teks", brandName = ""): string {
  const m = bincangMark(brandName);
  if (!m.label) return "";
  const dark = ground === "utama" || ground === "arang";
  if (variant === "teks") {
    const ink = ground === "utama" ? p.onUtama : ground === "arang" ? p.krem : p.arang;
    const kultur = ground === "utama" ? (p.onUtama === p.krem ? p.sorot : p.krem) : ground === "arang" ? p.accentOnArang : p.utama;
    return `<span class="wordmark" style="color:${ink}">${m.lead ? `${esc(m.lead)} ` : ""}<em style="color:${kultur}">${esc(m.last)}.</em></span>`;
  }
  const bubble = ground === "utama" ? p.onUtama : dark ? p.krem : p.utama;
  const letters = ground === "utama" ? p.utama : dark ? p.utama : p.krem;
  return `<svg class="bubble" viewBox="8 10 104 100" role="img" aria-label="${esc(m.label)}"><path d="M22 10 H98 Q112 10 112 24 V74 Q112 88 98 88 H54 L30 110 L34 88 H22 Q8 88 8 74 V24 Q8 10 22 10 Z" fill="${bubble}"></path><text x="60" y="66" text-anchor="middle" font-family="EB Garamond, serif" font-style="italic" font-weight="600" font-size="62" fill="${letters}">${esc(m.initials)}</text></svg>`;
}

const ground = (layout: BincangLayout, slideType?: string): Ground => {
  if (layout === "hottake") return "utama";
  if (layout === "versus") return "utama";
  if (layout === "kutipan") return "sorot";
  if (layout === "carousel") return slideType === "cover" || !slideType ? "utama" : slideType === "quote" ? "sorot" : slideType === "closing" ? "arang" : "terang";
  return "terang";
};

function photo(input: BincangInput, slots: SlideSlots, cls: string, label = "[FOTO]", style = ""): string {
  const attrs = slideSlotAttrs(slots, "image", "Gambar utama", !input.imageUrl) + (style ? ` style="${style}"` : "");
  if (input.imageUrl) return `<div class="photo ${cls}"${attrs}><img src="${esc(input.imageUrl)}" alt="" style="object-position:${crop(input.cropX)}% ${crop(input.cropY)}%"></div>`;
  return `<div class="photo ${cls} empty"${attrs}>${slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : `<span>${label}</span>`}</div>`;
}

function listRows(summary: string): string[] {
  return summary.split(/\r?\n/).map((line) => line.replace(/^\s*(\d+[.)]|[-•*])\s*/, "").trim()).filter(Boolean).slice(0, 5);
}

const pad = (n: number) => String(Math.max(1, n)).padStart(2, "0");

/** The text a cover design takes (the CoverPicker's fields; rubrik = the Stiker kit cover's tag, theme = Cahaya's). */
export interface ReelsCoverInput {
  templateId: string; title?: string; badge?: string; subtitle?: string; rubrik?: string; theme?: string; imageUrl?: string; imageSlots?: boolean;
  /** The workspace's main logo (a data URI when rendering) and its brand, for the dark version. */
  logoUrl?: string; brand?: WorkspaceBrand;
  /** The logo's size (1 = the design's own), from the workspace's Ukuran logo when the cover was made. */
  logoScale?: number;
}

/** The design that draws a Reels cover template: Bincang's covers, the Stiker kit's, Cahaya's or Arcade's. */
export function reelsCoverDesign(templateId: string): "bincang" | "stiker" | "cahaya" | "arcade" {
  if (CAHAYA_REELS_COVER_IDS.includes(templateId)) return "cahaya";
  if (ARCADE_REELS_COVER_IDS.includes(templateId)) return "arcade";
  return stikerLayoutFor(templateId) === "reels" ? "stiker" : "bincang";
}
/** A cover drawn without a photo (the mascot fills it). */
export const reelsCoverNeedsPhoto = (templateId: string): boolean => (cahayaLayoutFor(templateId) || arcadeLayoutFor(templateId)) !== "reels-maskot";

/** The page style a Reels cover is drawn with: its template's (layout, palette, logo). */
export function reelsCoverStyle(templateId: string, rubrik?: string, theme?: string, logoScale?: number): Record<string, any> {
  const style = plainCoverStyle(templateId, rubrik, theme);
  return logoScale && logoScale !== 1 ? { ...style, logoScale } : style;
}
function plainCoverStyle(templateId: string, rubrik?: string, theme?: string): Record<string, any> {
  const design = reelsCoverDesign(templateId);
  if (design === "cahaya") return { chLayout: cahayaLayoutFor(templateId), chTheme: theme === "terang" ? "terang" : "gelap", chRubrik: "berita", headline: { autoFit: true } };
  if (design === "arcade") return { arLayout: arcadeLayoutFor(templateId), arRubrik: "berita", headline: { autoFit: true } };
  if (design === "stiker") return stikerReelsCoverStyle(templateId, rubrik);
  const layout = bincangLayoutFor(templateId);
  if (!layout || !isReelsCoverTemplate(templateId)) throw new Error("Desain cover tidak dikenal.");
  return { nkLayout: layout, nkPalette: "sambal", nkLogo: "ikon", nkLabel: "auto", headline: { autoFit: true } };
}

/** A Reels cover design as a 1080 × 1920 document (the worker's cover step; the editor previews the same). */
export function reelsCoverHtml(input: ReelsCoverInput): string {
  const style = reelsCoverStyle(input.templateId, input.rubrik, input.theme, input.logoScale);
  const design = reelsCoverDesign(input.templateId);
  if (design === "cahaya" || design === "arcade") {
    const page = { slideType: "cover", headline: input.title || "", summary: input.subtitle || "", badge: input.badge || "", imageUrl: input.imageUrl, style, imageSlots: input.imageSlots, logoUrl: input.logoUrl, brand: input.brand };
    return design === "cahaya" ? renderCahayaHtml(page) : renderArcadeHtml(page);
  }
  if (design === "stiker") {
    return renderStikerHtml({ layout: "reels", slideType: "cover", headline: input.title || "", summary: input.subtitle || "", badge: input.badge || "", imageUrl: input.imageUrl, style, imageSlots: input.imageSlots, logoUrl: input.logoUrl, brand: input.brand });
  }
  return renderBincangHtml({ layout: style.nkLayout, slideType: "cover", headline: input.title || "", summary: input.subtitle || "", badge: input.badge || "", imageUrl: input.imageUrl, style, imageSlots: input.imageSlots });
}

export function renderBincangHtml(input: BincangInput): string {
  if (isBincangFotoLayout(input.layout)) return renderBincangFotoHtml({ ...input, layout: input.layout });
  const s = resolveBincangStyle(input.style);
  const p = BINCANG_PALETTES[s.palette];
  const layout = input.layout;
  /** The title's size: the page's own (editor "Ukuran judul") or the canvas's. */
  const title = (px: number) => bincangTitlePx(input.style, px);
  // Page options: photo height (% of the canvas's), one more paragraph, the page's own number.
  const photoHeight = s.photoSize === 100 ? "" : `height:calc(var(--k, 1) * ${u(472 * s.photoSize / 100)})`;
  const extra = (input.extra || "").trim();
  const extraHtml = extra ? `<p class="summary extra" style="color:${p.muted}">${esc(extra)}</p>` : "";
  const type = layout === "carousel" ? (["cover", "quote", "closing"].includes(input.slideType || "cover") ? input.slideType || "cover" : "item") : "single";
  const g = ground(layout, type === "item" ? "textImage" : input.slideType);
  const bg = g === "utama" ? p.utama : g === "arang" ? p.arang : g === "sorot" ? p.sorot : layout === "kabar" ? "#FFFFFF" : p.krem;
  const ink = g === "utama" ? p.onUtama : g === "arang" ? p.krem : p.arang;
  const accent = g === "utama" ? (layout === "carousel" && p.onUtama === p.krem ? p.sorot : p.accentOnUtama) : g === "arang" ? p.accentOnArang : p.utama;
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const headline = formatEditorialText(input.headline ?? "");
  const summary = (input.summary || "").trim();
  const badge = (input.badge || "").trim();
  const source = (input.source || "").trim();
  const number = input.slideCount ? `${input.slideNumber || 1}/${input.slideCount}` : "";
  const pill = (text: string, background: string, color: string, extra = "") => text ? `<span class="pill badge" style="background:${background};color:${color}${extra}">${esc(text)}</span>` : "";

  let right = "";
  let body = "";
  if (layout === "kabar") {
    right = `<span class="pill tag" style="background:${p.utama};color:${p.onUtama}">${esc(input.brandTagline || "KABAR TERKINI")}</span>`;
    body = `<div class="col gap-47">
      ${badge ? `<span class="kicker">${esc(badge)}</span>` : ""}
      ${photo(input, slots, "kabar-photo", "[FOTO BERITA]", photoHeight)}
      <h1 class="h-sans fit" style="font-size:${t(title(95))};line-height:.95;letter-spacing:-.035em">${headline}</h1>
      ${summary || source ? `<p class="summary" style="color:${p.muted}">${esc(summary)}${source ? `${summary ? " " : ""}<span class="source">Sumber: ${esc(source)}</span>` : ""}</p>` : ""}${extraHtml}
    </div>`;
  } else if (layout === "kutipan") {
    right = pill(badge || "KUTIPAN", p.arang, p.sorot);
    body = `<div class="col center gap-54">
      ${input.style?.quoteMarks === false ? "" : `<span class="mark" aria-hidden="true" style="color:${p.utama}">&#8220;</span>`}
      <h1 class="h-serif fit" style="font-size:${t(title(115))};line-height:1.02">${headline}</h1>
      ${summary || source || input.imageUrl ? `<div class="who">${input.imageUrl || slots.on ? photo(input, slots, "avatar", "") : ""}<div class="who-text">${summary ? `<strong class="subtitle">${esc(summary)}</strong>` : ""}${source ? `<span class="source">${esc(source)}</span>` : ""}</div></div>` : ""}
    </div>`;
  } else if (layout === "hottake") {
    right = `<span class="pill badge serif-pill" style="background:${p.krem};color:${p.utama}">${esc(badge || "Hot take")}</span>`;
    body = `<div class="col between">
      <span></span>
      <h1 class="h-sans fit" style="font-size:${t(title(155))};line-height:.9;letter-spacing:-.045em">${headline}</h1>
      ${summary ? `<span class="summary strong-line">${esc(summary)}</span>` : "<span></span>"}
    </div>`;
  } else if (layout === "peringkat") {
    right = pill(badge, p.sorot, p.arang);
    const rows = listRows(summary);
    body = `<div class="col gap-40">
      <h1 class="h-sans fit" style="font-size:${t(title(101))};line-height:.94;letter-spacing:-.04em">${headline}</h1>
      <ol class="rank summary">${rows.map((row, index) => `<li style="${index === 0 ? `background:${p.utama};color:${p.onUtama}` : "background:#FFFFFF"}"><span class="rank-n" style="color:${index === 0 ? p.onUtama : p.utama}">${index + 1}</span><span>${esc(row)}</span></li>`).join("")}</ol>
    </div>`;
  } else if (layout === "versus") {
    right = pill(badge || "VERSUS", p.krem, p.arang);
    return documentHtml(p, s, `<main class="nk vs" data-design="bincang" style="background:${p.arang};color:${p.krem}">
      <div class="vs-half vs-a" style="background:${p.utama};color:${p.onUtama}"><span class="vs-team">TIM A</span><h1 class="h-sans fit" style="font-size:${t(title(115))}">${headline}</h1></div>
      <div class="vs-half vs-b"><span class="vs-team" style="color:${p.sorot}">TIM B</span><p class="h-sans subtitle fit" style="font-size:${t(title(115))}">${formatEditorialText(summary)}</p>${source ? `<span class="source" style="color:${p.krem};opacity:.8">${esc(source)}</span>` : ""}</div>
      <span class="vs-badge" style="background:${p.label};color:${p.labelText}">vs</span>
      <div class="slot-left logo">${logoHtml(p, "utama", s.logo, input.brandName)}</div>
      <div class="slot-right">${right}</div>
    </main>`, input, accent);
  } else if (type === "cover") {
    right = number ? `<span class="number">${esc(number)}</span>` : "";
    body = `<div class="col between">
      ${badge ? `<span class="pill badge inline" style="background:${p.label};color:${p.labelText}">${esc(badge)}</span>` : "<span></span>"}
      <h1 class="h-sans fit" style="font-size:${t(title(148))};line-height:.92;letter-spacing:-.045em">${headline}</h1>
      <span class="swipe">${esc(summary || "Geser →")}</span>
    </div>`;
  } else if (type === "item") {
    right = number ? `<span class="number">${esc(number)}</span>` : "";
    body = `<div class="col gap-47">
      <span class="item-n" style="color:${p.utama}">${esc(input.numberText?.trim() || pad((input.slideNumber || 2) - 1))}</span>
      ${photo(input, slots, "item-photo", "[POSTER / STILL]", photoHeight)}
      <h1 class="h-serif fit" style="font-size:${t(title(101))};line-height:1;font-weight:600">${headline}</h1>
      ${summary ? `<p class="summary" style="color:${p.muted}">${esc(summary)}</p>` : ""}${extraHtml}
      ${source ? `<span class="source" style="color:${p.muted}">Sumber: ${esc(source)}</span>` : ""}
    </div>`;
  } else if (type === "quote") {
    right = number ? `<span class="number">${esc(number)}</span>` : "";
    body = `<div class="col between">
      <span class="kicker caps">${esc(badge || "FAKTA SERU")}</span>
      <h1 class="h-serif fit" style="font-size:${t(title(121))};line-height:1.02">${headline}</h1>
      ${source || summary ? `<span class="source strong-line">${esc(source ? `Sumber: ${source}` : summary)}</span>` : "<span></span>"}
    </div>`;
  } else {
    right = number ? `<span class="number">${esc(number)}</span>` : "";
    body = `<div class="col between">
      <span></span>
      <h1 class="h-sans fit" style="font-size:${t(title(135))};line-height:.94;letter-spacing:-.04em">${headline}</h1>
      ${summary ? `<span class="pill cta" style="background:${p.utama};color:${p.onUtama}">${esc(summary)}</span>` : "<span></span>"}
    </div>`;
  }
  return documentHtml(p, s, `<main class="nk nk-${layout}${type === "single" ? "" : ` nk-${type}`}" data-design="bincang" style="background:${bg};color:${ink}">
    <div class="slot-left logo">${logoHtml(p, g, s.logo, input.brandName)}</div>
    ${right ? `<div class="slot-right">${right}</div>` : ""}
    <section class="body">${body}</section>
  </main>`, input, accent);
}

function documentHtml(p: BincangPalette, s: BincangStyle, main: string, input: BincangInput, accent: string): string {
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${BINCANG_FONT_FACES}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:'Inter Tight',Inter,Arial,sans-serif}
  main{position:relative;width:100%;aspect-ratio:3/4;overflow:hidden}
  .slot-left{position:absolute;left:${u(80)};top:${u(80)};height:${u(72)};display:flex;align-items:center;z-index:2}
  .slot-right{position:absolute;right:${u(80)};top:${u(80)};height:${u(72)};display:flex;align-items:center;z-index:2}
  .bubble{height:${u(72)};width:auto;display:block}
  .wordmark{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;font-size:${u(44)};letter-spacing:-.04em;line-height:1;white-space:nowrap}
  .wordmark em{font-family:'EB Garamond',serif;font-style:italic;font-weight:500;font-size:1.16em;letter-spacing:0}
  .pill{display:inline-flex;align-items:center;height:${u(72)};padding:0 ${u(34)};border-radius:999px;font-size:${u(34)};font-weight:700;letter-spacing:.04em;white-space:nowrap}
  .pill.tag{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;border-radius:${u(20)};padding:0 ${u(27)};font-size:${u(37)};letter-spacing:0}
  .pill.serif-pill{font-family:'EB Garamond',serif;font-style:italic;font-weight:600;font-size:${u(47)};letter-spacing:0;border-radius:${u(20)};padding:0 ${u(27)}}
  .pill.inline{align-self:flex-start;height:auto;padding:${u(17)} ${u(37)};font-size:${t(37)}}
  .pill.cta{align-self:flex-start;height:auto;padding:${u(30)} ${u(54)};font-size:${t(47)};letter-spacing:0;white-space:normal}
  .number{font-size:${u(40)};font-weight:600}
  .body{position:absolute;left:${u(80)};right:${u(80)};top:${u(223)};bottom:${u(80)};display:flex;flex-direction:column;overflow:hidden}
  .col{display:flex;flex-direction:column;flex:1;min-height:0}
  .col.between{justify-content:space-between}.col.center{justify-content:center}
  .gap-40{gap:${u(40)}}.gap-47{gap:${u(47)}}.gap-54{gap:${u(54)}}
  h1,p{margin:0}
  .h-sans{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;overflow-wrap:anywhere;text-wrap:balance}
  .h-serif{font-family:'EB Garamond',serif;font-style:italic;font-weight:500;overflow-wrap:anywhere;text-wrap:pretty}
  .h-sans strong,.h-sans em{font-family:'EB Garamond',serif;font-style:italic;font-weight:500;font-size:1.15em;letter-spacing:0;color:${accent}}
  .h-serif strong,.h-serif em{font-weight:700;font-style:italic;color:${accent}}
  .kicker{font-size:${t(40)};font-weight:600}.kicker.caps{font-weight:700;letter-spacing:.08em;text-transform:uppercase}
  .summary{font-size:${t(44)};line-height:1.4;white-space:pre-line}
  .strong-line{font-size:${t(44)};font-weight:600}
  .source{font-size:${t(40)};font-weight:600}
  .photo{position:relative;flex:none;overflow:hidden;border-radius:${u(34)};background:rgba(0,0,0,.06);display:grid;place-items:center}
  .photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .photo.empty{border:${u(7)} dashed ${p.arang}55}.photo.empty span{font-size:${u(40)};font-weight:700;opacity:.6}
  .kabar-photo,.item-photo{height:calc(var(--k, 1) * ${u(472)})}
  .mark{font-family:'EB Garamond',serif;font-size:${u(371)};line-height:.45;height:${u(150)}}
  .who{display:flex;align-items:center;gap:${u(34)}}
  .avatar{width:${u(122)};height:${u(122)};border-radius:999px}
  .who-text{display:flex;flex-direction:column;gap:${u(6)}}.who-text strong{font-size:${t(47)}}.who-text .source{font-weight:500}
  .rank{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:${u(24)}}
  .rank li{display:flex;align-items:center;gap:${u(40)};border-radius:${u(34)};padding:${u(27)} ${u(40)};font-size:${t(47)};font-weight:600;line-height:1.2}
  .rank-n{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;font-size:${t(68)};width:${u(74)};flex:none}
  .item-n{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;font-size:${t(175)};line-height:.9;letter-spacing:-.05em}
  .swipe{align-self:flex-end;font-size:${t(47)};font-weight:700}
  .vs{display:grid;grid-template-rows:minmax(0,1fr) minmax(0,1fr)}
  .vs-half{display:flex;flex-direction:column;gap:${u(20)};min-height:0;overflow:hidden}
  .vs-a{padding:${u(223)} ${u(80)} ${u(101)};justify-content:flex-end}
  .vs-b{padding:${u(115)} ${u(80)} ${u(80)}}
  .vs .h-sans{line-height:.92;letter-spacing:-.04em}
  .vs-team{font-size:${u(37)};font-weight:700;letter-spacing:.08em}
  .vs-b .source{margin-top:${u(27)};font-size:${t(44)};font-weight:500}
  .vs-badge{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:${u(176)};height:${u(176)};border-radius:999px;display:flex;align-items:center;justify-content:center;font-family:'EB Garamond',serif;font-style:italic;font-weight:700;font-size:${u(88)}}
  ${titleFontCss(s.titleFont, "'Inter Tight',Inter")}</style>${imageSlotHead(slots.on)}</head><body>${main}
  <script>(async()=>{try{await document.fonts.ready;if(${s.autoFit}){const boxes=[...document.querySelectorAll('.body,.vs-half')];const over=()=>boxes.some(b=>b.scrollHeight>b.clientHeight+1);let k=1;document.documentElement.style.removeProperty('--k');while(over()&&k>0.55){k=Math.round((k-0.03)*100)/100;document.documentElement.style.setProperty('--k',k);}}}finally{document.body.dataset.layoutReady='true';}})();</script></body></html>`;
}
