import { CLASSIC_PAGE_SLIDE_TYPES, IMAGE_BASE_SLIDE_TYPES, CLASSIC_WHITE_IMAGES } from "./classic-white";
import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { ARCHIVO_FONT_FACES } from "./fonts/archivo-fonts";
import { imageSlotHead, imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";
import { EMPTY_BRAND, brandLogos, type WorkspaceBrand } from "./brand";
import { RUBRIK_NAME_MAX, designOverrideCss, mediaSizeOf } from "./design-overrides";
import { editorialFontCss } from "./editorial-style";
import { EXTRA_PAGE_SLIDE_TYPES } from "./extra-page-types";

/**
 * The Stiker kit's templates (see stiker-templates.ts for the source and rules):
 * Berita (photo full bleed, one headline with a kuning-blocked word), Tahukah Kamu (a question
 * over a tilted photo card; its carousel takes the isi pages and a CTA page), Ulasan (poster, score
 * sticker, verdict and +/– chips), Hot Take (a kuning claim card on tinta) and the Reels cover (a
 * stack of three stickers). Every feed page keeps the logo slot (x 80, y 80, 96 high) and one rubrik
 * tag top right; isi pages put the slide position there instead.
 *
 * Fields: headline = the slide's title (slideEditorialCopy), summary = its second text, badge = the
 * layout's small field (tag label, episode number, score or the Reels info pill), source = the line
 * at the bottom (sumber, platform, or the Hot Take call), image = the photo.
 *
 * The kit's look is the default, not a lock: the editor can rename and recolour the rubrik tag or
 * hide it, change every text's font, size, weight, colour and alignment, the page colour, the logo
 * (size, side, hidden), the photo's size and fit, and move each element (design-overrides.ts).
 */
export * from "./stiker-templates";
import { STIKER_TEMPLATES, STIKER_RUBRIKS, stikerLayoutFor, resolveStikerStyle, type StikerLayout, type StikerStyle, type StikerRubrik } from "./stiker-templates";

/** Registry entries (templateRegistry): the canvas (3:4, the Reels cover 9:16) sets the render size. */
export const STIKER_TEMPLATE_DEFINITIONS = STIKER_TEMPLATES.map((template) => ({
  ...CLASSIC_WHITE_IMAGES,
  id: template.id,
  slug: template.slug,
  name: template.name,
  dimensions: { ...template.dimensions },
  // The badge is a score, an episode number or a tag label here: new pages start without one.
  slideTypes: {
    ...Object.fromEntries(Object.entries(IMAGE_BASE_SLIDE_TYPES).map(([key, type]) => [key, { ...type, defaultContent: { ...(type.defaultContent || {}), ...("badge" in (type.defaultContent || {}) ? { badge: "" } : {}) } }])) as typeof IMAGE_BASE_SLIDE_TYPES,
    // Its claim card (quote) and CTA page (closing), then the extra pages; the Reels cover stays one page.
    ...(template.layout === "reels" ? {} : { quote: CLASSIC_PAGE_SLIDE_TYPES.quote, closing: CLASSIC_PAGE_SLIDE_TYPES.closing, ...EXTRA_PAGE_SLIDE_TYPES }),
  },
}));

export interface StikerInput {
  layout: StikerLayout;
  slideType?: string;
  headline?: string;
  summary?: string;
  badge?: string;
  source?: string;
  imageUrl?: string;
  cropX?: number;
  cropY?: number;
  /** An isi page's own number in place of the automatic one (content.nkNumber). */
  numberText?: string;
  /** 1-based position and count ("2/6" on isi pages; the last page has no "Geser"). */
  slideNumber?: number;
  slideCount?: number;
  style?: Record<string, any>;
  imageSlots?: boolean;
  slideId?: string;
  /** The workspace's logos, for style mkLogo "brand". */
  logoUrl?: string;
  logoAltUrl?: string;
  brand?: WorkspaceBrand;
  fontOrigin?: string;
}

// Sizes are px on the 1080-wide canvas; the document scales with its width (cqw).
const u = (px: number) => `${+(px / 10.8).toFixed(4)}cqw`;
/** Text sizes shrink together (--k) when a long text would overflow its box. */
const t = (px: number) => `calc(var(--k, 1) * ${+(px / 10.8).toFixed(4)}cqw)`;
const crop = (value?: number) => (Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50);
const ARROW = `<svg viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15h21M17 7l8 8-8 8"/></svg>`;

const THEMES = {
  kertas: { surface: "#F6F5EE", raised: "#FFFFFA", ink: "#141414", muted: "#5E5D55", garis: "#141414", bayangan: "#141414", pillBg: "#141414", pillInk: "#EEFF33" },
  tinta: { surface: "#141414", raised: "#26261F", ink: "#F6F5EE", muted: "#CFCDBF", garis: "#F6F5EE", bayangan: "#EEFF33", pillBg: "#EEFF33", pillInk: "#141414" },
} as const;

/** "8.5" or "8,5" → "8,5/10" (the kit writes scores Indonesian style); anything else as typed. */
export function stikerScore(value: string): string {
  const text = value.trim();
  return /^\d{1,2}([.,]\d)?$/.test(text) ? `${text.replace(".", ",")}/10` : text;
}

/** Ulasan's second text: the verdict, then "+ kelebihan" and "– kekurangan" lines as chips. */
export function stikerVerdict(summary: string): { verdict: string; pros: string[]; cons: string[] } {
  const lines = summary.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const pros = lines.filter((line) => line.startsWith("+")).map((line) => line.slice(1).trim()).filter(Boolean).slice(0, 3);
  const cons = lines.filter((line) => /^[-–—]/.test(line)).map((line) => line.replace(/^[-–—]\s*/, "").trim()).filter(Boolean).slice(0, 2);
  const verdict = lines.filter((line) => !line.startsWith("+") && !/^[-–—]/.test(line)).join(" ");
  return { verdict, pros, cons };
}

export function renderStikerHtml(input: StikerInput): string {
  const s = resolveStikerStyle(input.style, input.layout);
  const layout = s.layout;
  const type = ["textImage", "closing", "quote"].includes(input.slideType || "") ? input.slideType! : "cover";
  // Isi and CTA pages sit on the page colour; Hot Take is always tinta.
  const theme = THEMES[layout === "hottake" && type === "cover" ? "tinta" : s.theme];
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const headline = formatEditorialText(input.headline ?? "");
  const summary = (input.summary || "").trim();
  const badge = (input.badge || "").trim();
  const source = (input.source || "").trim();
  const rubrik = STIKER_RUBRIKS[s.rubrik];
  const style = input.style || {};
  // A rubrik of the page's own name (the tag keeps the chosen rubrik's colour unless recoloured).
  const rubrikName = typeof style.mkRubrikName === "string" ? style.mkRubrikName.trim().slice(0, RUBRIK_NAME_MAX) : "";
  const tagShown = style.categoryVisible !== false;
  const last = Boolean(input.slideCount && (input.slideNumber || 1) >= input.slideCount);
  const geser = last ? "" : `<span class="geser">Geser ${ARROW}</span>`;
  const reels = layout === "reels" && type === "cover";

  const photo = (cls: string, label: string, style = "") => {
    const attrs = slideSlotAttrs(slots, "image", "Gambar utama", !input.imageUrl) + (style ? ` style="${style}"` : "");
    if (input.imageUrl) return `<div class="photo ${cls}"${attrs}><img src="${esc(input.imageUrl)}" alt="" style="object-position:${crop(input.cropX)}% ${crop(input.cropY)}%"></div>`;
    return `<div class="photo ${cls} empty"${attrs}>${slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : `<span class="empty-label">${label}</span>`}</div>`;
  };
  const tag = (name: StikerRubrik, label: string, extra = "") => !tagShown ? "" :
    `<span class="tag category${name === "kolab" ? " tag--kolab" : ""}" style="background:${STIKER_RUBRIKS[name].color}${extra}">${esc(rubrikName || STIKER_RUBRIKS[name].tag)}${label ? ` <span class="no">${esc(label)}</span>` : ""}</span>`;
  const tagSlot = (html: string) => (html ? `<div class="tag-slot">${html}</div>` : "");
  const logo = logoHtml(s, input, layout === "ulasan" && type === "cover", reels);
  const fit = (box: string, inner: string) => `<div class="fitbox" style="${box}"><div class="fit-inner">${inner}</div></div>`;

  let body = "";
  if (type === "textImage") {
    const number = input.numberText?.trim() || String(Math.max(1, (input.slideNumber || 2) - 1));
    const position = input.slideCount ? `${input.slideNumber || 1}/${input.slideCount}` : "";
    body = `${logo}${position ? tagSlot(`<span class="tag tag--posisi">${esc(position)}</span>`) : ""}
      <div class="kartu" style="left:${u(80)};top:${u(240)};width:${u(920)};height:${u(620)}">${photo("", "Foto item")}</div>
      ${fit(`left:${u(80)};right:${u(80)};top:${u(910)};bottom:${u(last ? 80 : 160)};justify-content:flex-start`, `<div class="item-row"><span class="nomor">${esc(number)}</span><h2 class="subjudul hl heading">${headline}</h2></div>${summary ? `<p class="isi sm summary" style="margin-top:${u(28)}">${esc(summary)}</p>` : ""}${source ? `<p class="sumber src source" style="margin-top:${u(20)}">${esc(sourceLine(source))}</p>` : ""}`)}
      ${geser}`;
  } else if (type === "closing") {
    body = `${logo}${tagSlot(tag(s.rubrik, ""))}
      ${fit(`left:${u(80)};right:${u(80)};top:${u(260)};bottom:${u(200)};justify-content:center`, `<h1 class="judul hl" style="font-size:${t(104)}">${headline || "Suka seri ini?"}</h1><div class="cta-row"><span class="cta">${esc(summary || (input.brand?.instagram ? `Follow ${input.brand.instagram}` : "Follow kami"))}</span></div>`)}
      ${source ? `<p class="sumber src source" style="position:absolute;left:${u(80)};right:${u(80)};bottom:${u(72)}">${esc(source)}</p>` : ""}`;
  } else if (type === "quote") {
    body = `${logo}${tagSlot(tag(s.rubrik, ""))}
      ${fit(`left:${u(80)};right:${u(80)};top:${u(260)};bottom:${u(160)};justify-content:center`, claimCard(headline, rubrik.color === "#EEFF33" ? "#141414" : rubrik.color, theme.raised === "#FFFFFA" ? "#141414" : "#FFFFFA") + (summary ? `<p class="isi sm summary" style="margin-top:${u(64)}">${esc(summary)}</p>` : ""))}
      ${geser}`;
  } else if (layout === "kyc") {
    body = `${logo}${tagSlot(tag(s.rubrik, badge ? `#${badge.replace(/^#/, "")}` : ""))}
      ${fit(`left:${u(80)};right:${u(80)};top:${u(250)};bottom:${u(820)};justify-content:flex-start`, `<h1 class="judul hl" style="font-size:${t(104)}">${headline}</h1>`)}
      <div class="kartu" style="left:${u(110)};top:${u(640)};width:${u(860)};height:${u(560)};transform:rotate(-3deg)">${photo("", "Foto / key art")}</div>
      ${summary ? `<p class="sumber sm summary" style="position:absolute;left:${u(80)};right:${u(330)};bottom:${u(84)}">${esc(summary)}</p>` : ""}
      ${geser}`;
  } else if (layout === "ulasan") {
    const { verdict, pros, cons } = stikerVerdict(summary);
    const chips = [...pros.map((text) => `<span class="chip">+ ${esc(text)}</span>`), ...cons.map((text) => `<span class="chip chip--minus">– ${esc(text)}</span>`)].join("");
    body = `${photo("", "Poster / still", `left:0;top:0;width:100%;height:${u(820)}`)}${logo}${tagSlot(tag(s.rubrik, ""))}
      ${badge ? `<span class="stiker stiker--skor" style="background:${rubrik.color === "#141414" ? "#EEFF33" : rubrik.color}">${esc(stikerScore(badge))}</span>` : ""}
      ${fit(`left:${u(80)};right:${u(80)};top:${u(880)};bottom:${u(source ? 130 : 80)};justify-content:flex-start`, `<h1 class="subjudul hl">${headline}</h1>${verdict ? `<p class="isi sm summary" style="margin-top:${u(24)}">${esc(verdict)}</p>` : ""}${chips ? `<div class="chips">${chips}</div>` : ""}`)}
      ${source ? `<p class="sumber src source" style="position:absolute;left:${u(80)};right:${u(80)};bottom:${u(64)}">${esc(source)}</p>` : ""}`;
  } else if (layout === "hottake") {
    body = `${logo}${tagSlot(tag(s.rubrik, badge))}
      ${fit(`left:${u(80)};right:${u(80)};top:${u(300)};bottom:${u(230)};justify-content:flex-start`, claimCard(headline, rubrik.color === "#141414" ? "#EEFF33" : rubrik.color, "#FFFFFA") + (summary ? `<p class="isi sm summary" style="margin-top:${u(70)};color:#E9E7DC">${esc(summary)}</p>` : ""))}
      <div class="cta-slot"><span class="cta">${esc(source || "Setuju? Tulis di komentar")}</span></div>`;
  } else if (reels) {
    const stack = [
      headline ? `<span class="stiker hl headline">${headline}</span>` : "",
      summary ? `<span class="stiker stiker--putih sm summary">${esc(summary)}</span>` : "",
      badge ? `<span class="stiker stiker--pill">${esc(badge)}</span>` : "",
    ].join("");
    body = `${photo("", "Frame video", "inset:0")}<div class="gelap" style="height:${u(700)}"></div>${logo}
      ${fit(`left:${u(80)};right:${u(80)};top:${u(700)};bottom:${u(520)};justify-content:center`, `<div class="stack">${stack}</div>`)}
      ${tagShown ? `<div class="tag-slot tag-slot--reels" style="position:absolute;left:${u(80)};top:${u(1440)}">${tag(s.rubrik, "")}</div>` : ""}`;
  } else {
    // Berita: the photo full bleed, the headline over a tinta fade, the source bottom left.
    body = `${photo("", "Foto utama · full bleed", "inset:0")}<div class="gelap" style="height:${u(900)}"></div>${logo}${tagSlot(tag(s.rubrik, badge))}
      ${fit(`left:${u(80)};right:${u(80)};top:${u(260)};bottom:${u(150)};justify-content:flex-end;color:#FFFFFA`, `<h1 class="judul hl" style="color:#FFFFFA">${headline}</h1>${summary ? `<p class="isi sm summary" style="margin-top:${u(28)};color:#E9E7DC">${esc(summary)}</p>` : ""}`)}
      ${source ? `<p class="sumber src source" style="position:absolute;left:${u(80)};right:${u(80)};bottom:${u(64)};color:#CFCDBF">${esc(sourceLine(source))}</p>` : ""}`;
  }

  return documentHtml(s, theme, `<main class="mk mk-${layout} mk-${type}${reels ? " mk-reels" : ""}" data-design="stiker" style="aspect-ratio:1080/${reels ? 1920 : 1440}">${body}</main>`, slots, style, input.fontOrigin, reels);
}

const sourceLine = (source: string) => (/^(sumber|via|foto|kredit)\b/i.test(source) ? source : `Sumber: ${source}`);

/** Hot Take's claim: a kuning card tilted −2° with a light line and a shadow in the rubrik colour. */
function claimCard(headline: string, shadow: string, line: string): string {
  const text = headline.trim();
  const quoted = !text || /^[“"«]/.test(text) ? text : `“${text}”`;
  return `<div class="klaim" style="border-color:${line};box-shadow:${u(14)} ${u(14)} 0 ${shadow}"><h1 class="judul hl" style="font-size:${t(92)};color:#141414">${quoted}</h1></div>`;
}

function logoHtml(s: StikerStyle, input: StikerInput, onPhoto: boolean, reels: boolean): string {
  if (input.style?.logoVisible === false) return "";
  const cls = reels ? "logo logo--reels" : "logo";
  // The workspace's own logo: "utama" as uploaded, "putih" its version for dark backgrounds, and
  // "brand" (Otomatis) that version only on a photo or the tinta page. No workspace logo, no logo.
  const onDark = s.logo === "putih" || (s.logo === "brand" && (onPhoto || s.theme === "tinta"));
  const logos = brandLogos({ brand: input.brand || EMPTY_BRAND, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, "mokultur", "", onDark);
  return logos[0] ? `<img class="${cls}" src="${esc(logos[0].src)}" alt="${esc(logos[0].alt)}">` : "";
}

/** What the editor's controls change here (and the text parts, through designOverrideCss). */
const SELECTORS = {
  headline: ".hl", summary: ".sm", source: ".src", category: ".tag:not(.tag--posisi)",
  logo: ".logo", text: ".fitbox,.cta-slot", media: ".kartu,main>.photo",
} as const;

function documentHtml(s: StikerStyle, theme: (typeof THEMES)[keyof typeof THEMES], main: string, slots: SlideSlots, style: Record<string, any> = {}, fontOrigin = "", reels = false): string {
  const overrides = designOverrideCss(style, SELECTORS, { emphasisBlock: s.emphasis === "sorot" });
  const background = typeof style.backgroundColor === "string" && /^#[0-9a-f]{6}$/i.test(style.backgroundColor) ? style.backgroundColor : "";
  const logoScale = Number.isFinite(Number(style.logoScale)) ? Math.max(0.4, Math.min(1.8, Number(style.logoScale))) : 1;
  // The Reels cover's logo stands in the middle until a side is picked, the other pages' on the left.
  const logoPosition = ["left", "center", "right"].includes(style.logoPosition) ? style.logoPosition : reels ? "center" : "left";
  const mediaScale = mediaSizeOf(style) / 100;
  // The page's own choices, only where they differ from the kit (so an untouched page is unchanged).
  const custom = [
    background ? `main{background:${background}}` : "",
    logoScale !== 1 ? (reels ? `.logo{width:${u(170 * logoScale)}!important}` : `.logo{height:${u(96 * logoScale)}!important}`) : "",
    !reels && logoPosition === "center" ? `.logo{left:50%!important;transform:translateX(-50%)}` : "",
    !reels && logoPosition === "right" ? `.logo{left:auto!important;right:${u(80)}}` : "",
    reels && logoPosition === "left" ? `.logo{left:${u(80)};transform:none}` : "",
    reels && logoPosition === "right" ? `.logo{left:auto;right:${u(80)};transform:none}` : "",
    mediaScale !== 1 ? `.kartu,main>.photo{scale:${mediaScale}}` : "",
    // Rounded photos: the kit's cards are 20 px round, full-bleed photos square, until a page picks a radius.
    Number.isFinite(Number(style.mediaRadius)) && style.mediaRadius !== null && style.mediaRadius !== "" ? `.kartu,main>.photo{border-radius:${u(Math.max(0, Math.min(100, Number(style.mediaRadius))))}}` : "",
    style.mediaFit === "contain" ? `.photo img{object-fit:contain}` : "",
  ].filter(Boolean).join("\n");
  const emphasis = s.emphasis === "italic"
    ? `font-style:italic;font-weight:900;background:none;color:inherit`
    : `font-style:normal;font-weight:900;background:#EEFF33;color:#141414;padding:0 .14em;margin:0 -.04em;-webkit-box-decoration-break:clone;box-decoration-break:clone`;
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${ARCHIVO_FONT_FACES}${overrides.editorialFonts ? editorialFontCss(fontOrigin) : ""}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:Archivo,'Arial Black',system-ui,sans-serif}
  main{position:relative;width:100%;overflow:hidden;background:${theme.surface};color:${theme.ink}}
  h1,h2,p{margin:0}
  .logo{position:absolute;left:${u(80)};top:${u(80)};height:${u(96)};width:auto;z-index:3}
  .logo--reels{left:50%;top:${u(232)};width:${u(170)};height:auto;transform:translateX(-50%)}
  .tag-slot{position:absolute;right:${u(80)};top:${u(80)};height:${u(96)};display:flex;align-items:center;z-index:3}
  .tag{display:inline-flex;align-items:center;gap:${u(10)};padding:${u(12)} ${u(24)};border:${u(3)} solid #141414;border-radius:999px;color:#141414;font-weight:800;font-size:${u(26)};line-height:1;letter-spacing:.12em;text-transform:uppercase;box-shadow:${u(6)} ${u(6)} 0 #141414;white-space:nowrap}
  .tag .no{font-weight:900;letter-spacing:0;opacity:.9}
  .tag--kolab{color:#EEFF33;box-shadow:${u(6)} ${u(6)} 0 #EEFF33}
  .tag--posisi{background:#FFFFFA!important;letter-spacing:.04em}
  .judul{font-weight:900;font-size:${t(96)};line-height:1;letter-spacing:-.03em;overflow-wrap:anywhere;text-wrap:balance}
  .judul strong,.judul em,.subjudul strong,.subjudul em,.stiker strong,.stiker em{${emphasis}}
  .subjudul{font-weight:800;font-size:${t(56)};line-height:1.1;letter-spacing:-.01em;overflow-wrap:anywhere;text-wrap:balance}
  .isi{font-weight:500;font-size:${t(36)};line-height:1.4;white-space:pre-line}
  .sumber{font-weight:500;font-size:${u(24)};line-height:1.35;color:${theme.muted};z-index:2}
  .fitbox{position:absolute;display:flex;flex-direction:column;overflow:hidden;z-index:2}
  .kartu{position:absolute;background:${theme.raised};border:${u(3)} solid ${theme.garis};border-radius:${u(20)};box-shadow:${u(8)} ${u(8)} 0 ${theme.bayangan};overflow:hidden;z-index:1}
  .photo{position:absolute;inset:0;overflow:hidden;display:grid;place-items:center;background:linear-gradient(140deg,#8C8A7E 0%,#5E5D55 55%,#3A3A33 100%)}
  .photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .empty-label{color:rgba(255,255,250,.55);font-weight:800;font-size:${u(28)};letter-spacing:.12em;text-transform:uppercase}
  .gelap{position:absolute;left:0;right:0;bottom:0;background:linear-gradient(180deg,rgba(20,20,20,0) 0%,rgba(20,20,20,.88) 70%,rgba(20,20,20,.95) 100%)}
  .geser{position:absolute;right:${u(80)};bottom:${u(72)};display:inline-flex;align-items:center;gap:${u(12)};padding:${u(14)} ${u(28)};background:${theme.pillBg};color:${theme.pillInk};border-radius:999px;font-weight:800;font-size:${u(28)};line-height:1;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap;z-index:3}
  .geser svg{width:${u(30)};height:${u(30)}}
  .item-row{display:flex;align-items:center;gap:${u(32)}}
  .nomor{flex:none;display:inline-flex;align-items:center;justify-content:center;width:${u(112)};height:${u(112)};border-radius:999px;background:${theme.pillBg};color:${theme.pillInk};font-weight:900;font-size:${u(60)};line-height:1;letter-spacing:-.03em}
  .stiker{display:inline-block;max-width:${u(920)};padding:${u(18)} ${u(32)};background:#EEFF33;color:#141414;border:${u(6)} solid #141414;border-radius:${u(26)};box-shadow:${u(12)} ${u(12)} 0 #141414;font-weight:900;font-size:${t(48)};line-height:1.05;letter-spacing:-.02em;text-align:center;overflow-wrap:anywhere;transform:rotate(-4deg)}
  .stiker--putih{background:#FFFFFA;font-style:italic;transform:rotate(6deg)}
  .stiker--pill{background:#141414;color:#EEFF33;border-color:#141414;box-shadow:${u(12)} ${u(12)} 0 #EEFF33;border-radius:999px;font-size:${t(34)};font-weight:800;letter-spacing:.08em;text-transform:uppercase;padding:${u(14)} ${u(30)}}
  .stiker--skor{position:absolute;right:${u(90)};top:${u(690)};font-size:${u(72)};padding:${u(20)} ${u(36)};transform:rotate(6deg);z-index:3}
  .stack{display:flex;flex-direction:column;align-items:center;gap:${u(34)};padding:${u(12)} ${u(24)} ${u(24)}}
  .chips{display:flex;flex-wrap:wrap;gap:${u(16)};margin-top:${u(36)}}
  .chip{display:inline-flex;padding:${u(8)} ${u(18)};border:${u(3)} solid #141414;border-radius:${u(12)};background:#FFFFFA;color:#141414;font-weight:800;font-size:${t(26)}}
  .chip--minus{background:#F6F5EE}
  .klaim{background:#EEFF33;border:${u(6)} solid;border-radius:${u(26)};padding:${u(56)} ${u(60)};margin:${u(16)} ${u(30)} ${u(14)} ${u(16)};transform:rotate(-2deg)}
  .cta-row{margin-top:${u(64)}}
  .cta-slot{position:absolute;left:${u(80)};right:${u(80)};bottom:${u(90)};z-index:2}
  .cta{display:inline-flex;align-items:center;gap:${u(16)};padding:${u(22)} ${u(40)};background:#EEFF33;color:#141414;border:${u(6)} solid #141414;border-radius:999px;box-shadow:${u(12)} ${u(12)} 0 ${theme.bayangan};font-weight:900;font-size:${t(40)};line-height:1.1}
  .mk-hottake.mk-cover .cta{box-shadow:none}
  ${custom}
  ${overrides.css}
  </style>${imageSlotHead(slots.on)}</head><body>${main}
  <script>(async()=>{try{await document.fonts.ready;if(${s.autoFit}){const boxes=[...document.querySelectorAll('.fitbox')];const over=()=>boxes.some(b=>{const i=b.firstElementChild;return i&&i.offsetHeight>b.clientHeight+1});let k=1;document.documentElement.style.removeProperty('--k');while(over()&&k>0.5){k=Math.round((k-0.03)*100)/100;document.documentElement.style.setProperty('--k',k);}}}finally{document.body.dataset.layoutReady='true';}})();</script></body></html>`;
}

// --- Reels cover (CoverPicker "Desain") ----------------------------------------------------------
/** The page style the kit's Reels cover is drawn with (its rubrik tag may change per cover). */
export function stikerReelsCoverStyle(templateId: string, rubrik?: string): Record<string, any> {
  if (stikerLayoutFor(templateId) !== "reels") throw new Error("Desain cover tidak dikenal.");
  return { mkLayout: "reels", mkRubrik: rubrik && rubrik in STIKER_RUBRIKS ? rubrik : "berita", headline: { autoFit: true } };
}

// --- Editor defaults -----------------------------------------------------------------------------
/**
 * The type and colours a kit page draws with, as editorial text styles: the editor shows these until
 * a person changes one (only what the page style sets is applied). Sizes and letter spacing are export
 * px. The title's size depends on the page: a cover headline, an isi item, a claim card or a sticker.
 */
export function stikerTextDefaults(style: Record<string, any> | undefined, layoutFallback: StikerLayout, slideType = "cover") {
  const s = resolveStikerStyle(style, layoutFallback);
  const type = ["textImage", "closing", "quote"].includes(slideType) ? slideType : "cover";
  const theme = THEMES[s.layout === "hottake" && type === "cover" ? "tinta" : s.theme];
  const onPhoto = s.layout === "berita" && type === "cover";
  const claim = type === "quote" || (s.layout === "hottake" && type === "cover");
  const sticker = s.layout === "reels" && type === "cover";
  const item = type === "textImage" || (s.layout === "ulasan" && type === "cover");
  const size = sticker ? 48 : item ? 56 : claim ? 92 : type === "closing" || s.layout === "kyc" ? 104 : 96;
  const font = "archivo" as const;
  const rubrik = STIKER_RUBRIKS[s.rubrik];
  return {
    logoPosition: sticker ? "center" as const : "left" as const,
    headline: {
      fontFamily: font, fontSize: size, fontWeight: item ? 800 : 900, color: onPhoto ? "#FFFFFA" : claim || sticker ? "#141414" : theme.ink,
      lineHeight: item ? 1.1 : sticker ? 1.05 : 1, letterSpacing: +(size * (item ? -0.01 : sticker ? -0.02 : -0.03)).toFixed(1),
      textAlign: sticker ? "center" as const : "left" as const, emphasisBackgroundColor: "#EEFF33", emphasisWeight: 900, autoFit: true,
    },
    summary: { fontFamily: font, fontSize: 36, fontWeight: 500, color: onPhoto || (s.layout === "hottake" && type === "cover") ? "#E9E7DC" : theme.ink, lineHeight: 1.4, letterSpacing: 0, textAlign: "left" as const },
    source: { fontFamily: font, fontSize: 24, fontWeight: 500, color: onPhoto ? "#CFCDBF" : theme.muted, letterSpacing: 0, textAlign: "left" as const },
    category: { fontFamily: font, fontSize: 26, fontWeight: 800, color: s.rubrik === "kolab" ? "#EEFF33" : "#141414", backgroundColor: rubrik.color, backgroundEnabled: true, backgroundRadius: 100, letterSpacing: 3.1, textAlign: "left" as const },
    backgroundColor: theme.surface,
  };
}

// --- Shared with the extra pages (stiker-pages.ts) -----------------------------------------
export { THEMES as STIKER_THEMES, logoHtml as stikerLogoHtml, sourceLine as stikerSourceLine };
