import { IMAGE_BASE_SLIDE_TYPES, MOKULTUR_WHITE_IMAGES } from "./classic-white";
import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { ARCHIVO_FONT_FACES } from "./fonts/archivo-fonts";
import { imageSlotHead, imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";
import { EMPTY_BRAND, brandLogos, type WorkspaceBrand } from "./brand";
import { MOKULTUR_LOGO_PUTIH, MOKULTUR_LOGO_UTAMA } from "./mokultur-kit-logos";

/**
 * The Mokultur brand kit's templates (see mokultur-kit-templates.ts for the source and rules):
 * Berita (photo full bleed, one headline with a kuning-blocked word), Know Your Culture (a question
 * over a tilted photo card; its carousel takes the isi pages and a CTA page), Ulasan (poster, score
 * sticker, verdict and +/– chips), Hot Take (a kuning claim card on tinta) and the Reels cover (a
 * stack of three stickers). Every feed page keeps the logo slot (x 80, y 80, 96 high) and one rubrik
 * tag top right; isi pages put the slide position there instead.
 *
 * Fields: headline = the slide's title (slideEditorialCopy), summary = its second text, badge = the
 * layout's small field (tag label, episode number, score or the Reels info pill), source = the line
 * at the bottom (sumber, platform, or the Hot Take call), image = the photo.
 */
export * from "./mokultur-kit-templates";
import { MOKULTUR_KIT_TEMPLATES, MOKULTUR_RUBRIKS, mokulturKitLayoutFor, resolveMokulturKitStyle, type MokulturKitLayout, type MokulturKitStyle, type MokulturRubrik } from "./mokultur-kit-templates";

/** Registry entries (templateRegistry): the canvas (3:4, the Reels cover 9:16) sets the render size. */
export const MOKULTUR_KIT_TEMPLATE_DEFINITIONS = MOKULTUR_KIT_TEMPLATES.map((template) => ({
  ...MOKULTUR_WHITE_IMAGES,
  id: template.id,
  slug: template.slug,
  name: template.name,
  dimensions: { ...template.dimensions },
  // The badge is a score, an episode number or a tag label here: new pages start without one.
  slideTypes: Object.fromEntries(Object.entries(IMAGE_BASE_SLIDE_TYPES).map(([key, type]) => [key, { ...type, defaultContent: { ...(type.defaultContent || {}), ...("badge" in (type.defaultContent || {}) ? { badge: "" } : {}) } }])) as typeof IMAGE_BASE_SLIDE_TYPES,
}));

export interface MokulturKitInput {
  layout: MokulturKitLayout;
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
export function mokulturScore(value: string): string {
  const text = value.trim();
  return /^\d{1,2}([.,]\d)?$/.test(text) ? `${text.replace(".", ",")}/10` : text;
}

/** Ulasan's second text: the verdict, then "+ kelebihan" and "– kekurangan" lines as chips. */
export function mokulturVerdict(summary: string): { verdict: string; pros: string[]; cons: string[] } {
  const lines = summary.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const pros = lines.filter((line) => line.startsWith("+")).map((line) => line.slice(1).trim()).filter(Boolean).slice(0, 3);
  const cons = lines.filter((line) => /^[-–—]/.test(line)).map((line) => line.replace(/^[-–—]\s*/, "").trim()).filter(Boolean).slice(0, 2);
  const verdict = lines.filter((line) => !line.startsWith("+") && !/^[-–—]/.test(line)).join(" ");
  return { verdict, pros, cons };
}

export function renderMokulturKitHtml(input: MokulturKitInput): string {
  const s = resolveMokulturKitStyle(input.style, input.layout);
  const layout = s.layout;
  const type = ["textImage", "closing", "quote"].includes(input.slideType || "") ? input.slideType! : "cover";
  // Isi and CTA pages sit on the page colour; Hot Take is always tinta.
  const theme = THEMES[layout === "hottake" && type === "cover" ? "tinta" : s.theme];
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const headline = formatEditorialText(input.headline ?? "");
  const summary = (input.summary || "").trim();
  const badge = (input.badge || "").trim();
  const source = (input.source || "").trim();
  const rubrik = MOKULTUR_RUBRIKS[s.rubrik];
  const last = Boolean(input.slideCount && (input.slideNumber || 1) >= input.slideCount);
  const geser = last ? "" : `<span class="geser">Geser ${ARROW}</span>`;
  const reels = layout === "reels" && type === "cover";

  const photo = (cls: string, label: string, style = "") => {
    const attrs = slideSlotAttrs(slots, "image", "Gambar utama", !input.imageUrl) + (style ? ` style="${style}"` : "");
    if (input.imageUrl) return `<div class="photo ${cls}"${attrs}><img src="${esc(input.imageUrl)}" alt="" style="object-position:${crop(input.cropX)}% ${crop(input.cropY)}%"></div>`;
    return `<div class="photo ${cls} empty"${attrs}>${slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : `<span class="empty-label">${label}</span>`}</div>`;
  };
  const tag = (name: MokulturRubrik, label: string, extra = "") =>
    `<span class="tag${name === "kolab" ? " tag--kolab" : ""}" style="background:${MOKULTUR_RUBRIKS[name].color}${extra}">${esc(MOKULTUR_RUBRIKS[name].tag)}${label ? ` <span class="no">${esc(label)}</span>` : ""}</span>`;
  const tagSlot = (html: string) => `<div class="tag-slot">${html}</div>`;
  const logo = logoHtml(s, input, layout === "ulasan" && type === "cover", reels);
  const fit = (box: string, inner: string) => `<div class="fitbox" style="${box}"><div class="fit-inner">${inner}</div></div>`;

  let body = "";
  if (type === "textImage") {
    const number = input.numberText?.trim() || String(Math.max(1, (input.slideNumber || 2) - 1));
    const position = input.slideCount ? `${input.slideNumber || 1}/${input.slideCount}` : "";
    body = `${logo}${position ? tagSlot(`<span class="tag tag--posisi">${esc(position)}</span>`) : ""}
      <div class="kartu" style="left:${u(80)};top:${u(240)};width:${u(920)};height:${u(620)}">${photo("", "Foto item")}</div>
      ${fit(`left:${u(80)};right:${u(80)};top:${u(910)};bottom:${u(last ? 80 : 160)};justify-content:flex-start`, `<div class="item-row"><span class="nomor">${esc(number)}</span><h2 class="subjudul">${headline}</h2></div>${summary ? `<p class="isi" style="margin-top:${u(28)}">${esc(summary)}</p>` : ""}${source ? `<p class="sumber" style="margin-top:${u(20)}">${esc(sourceLine(source))}</p>` : ""}`)}
      ${geser}`;
  } else if (type === "closing") {
    body = `${logo}${tagSlot(tag(s.rubrik, ""))}
      ${fit(`left:${u(80)};right:${u(80)};top:${u(260)};bottom:${u(200)};justify-content:center`, `<h1 class="judul" style="font-size:${t(104)}">${headline || "Suka seri ini?"}</h1><div class="cta-row"><span class="cta">${esc(summary || "Follow @mokultur")}</span></div>`)}
      ${source ? `<p class="sumber" style="position:absolute;left:${u(80)};right:${u(80)};bottom:${u(72)}">${esc(source)}</p>` : ""}`;
  } else if (type === "quote") {
    body = `${logo}${tagSlot(tag(s.rubrik, ""))}
      ${fit(`left:${u(80)};right:${u(80)};top:${u(260)};bottom:${u(160)};justify-content:center`, claimCard(headline, rubrik.color === "#EEFF33" ? "#141414" : rubrik.color, theme.raised === "#FFFFFA" ? "#141414" : "#FFFFFA") + (summary ? `<p class="isi" style="margin-top:${u(64)}">${esc(summary)}</p>` : ""))}
      ${geser}`;
  } else if (layout === "kyc") {
    body = `${logo}${tagSlot(tag(s.rubrik, badge ? `#${badge.replace(/^#/, "")}` : ""))}
      ${fit(`left:${u(80)};right:${u(80)};top:${u(250)};bottom:${u(820)};justify-content:flex-start`, `<h1 class="judul" style="font-size:${t(104)}">${headline}</h1>`)}
      <div class="kartu" style="left:${u(110)};top:${u(640)};width:${u(860)};height:${u(560)};transform:rotate(-3deg)">${photo("", "Foto / key art")}</div>
      ${summary ? `<p class="sumber" style="position:absolute;left:${u(80)};right:${u(330)};bottom:${u(84)}">${esc(summary)}</p>` : ""}
      ${geser}`;
  } else if (layout === "ulasan") {
    const { verdict, pros, cons } = mokulturVerdict(summary);
    const chips = [...pros.map((text) => `<span class="chip">+ ${esc(text)}</span>`), ...cons.map((text) => `<span class="chip chip--minus">– ${esc(text)}</span>`)].join("");
    body = `${photo("", "Poster / still", `left:0;top:0;width:100%;height:${u(820)}`)}${logo}${tagSlot(tag(s.rubrik, ""))}
      ${badge ? `<span class="stiker stiker--skor" style="background:${rubrik.color === "#141414" ? "#EEFF33" : rubrik.color}">${esc(mokulturScore(badge))}</span>` : ""}
      ${fit(`left:${u(80)};right:${u(80)};top:${u(880)};bottom:${u(source ? 130 : 80)};justify-content:flex-start`, `<h1 class="subjudul">${headline}</h1>${verdict ? `<p class="isi" style="margin-top:${u(24)}">${esc(verdict)}</p>` : ""}${chips ? `<div class="chips">${chips}</div>` : ""}`)}
      ${source ? `<p class="sumber" style="position:absolute;left:${u(80)};right:${u(80)};bottom:${u(64)}">${esc(source)}</p>` : ""}`;
  } else if (layout === "hottake") {
    body = `${logo}${tagSlot(tag(s.rubrik, badge))}
      ${fit(`left:${u(80)};right:${u(80)};top:${u(300)};bottom:${u(230)};justify-content:flex-start`, claimCard(headline, rubrik.color === "#141414" ? "#EEFF33" : rubrik.color, "#FFFFFA") + (summary ? `<p class="isi" style="margin-top:${u(70)};color:#E9E7DC">${esc(summary)}</p>` : ""))}
      <div class="cta-slot"><span class="cta">${esc(source || "Setuju? Tulis di komentar")}</span></div>`;
  } else if (reels) {
    const stack = [
      headline ? `<span class="stiker">${headline}</span>` : "",
      summary ? `<span class="stiker stiker--putih">${esc(summary)}</span>` : "",
      badge ? `<span class="stiker stiker--pill">${esc(badge)}</span>` : "",
    ].join("");
    body = `${photo("", "Frame video", "inset:0")}<div class="gelap" style="height:${u(700)}"></div>${logo}
      ${fit(`left:${u(80)};right:${u(80)};top:${u(700)};bottom:${u(520)};justify-content:center`, `<div class="stack">${stack}</div>`)}
      <div style="position:absolute;left:${u(80)};top:${u(1440)}">${tag(s.rubrik, "")}</div>`;
  } else {
    // Berita: the photo full bleed, the headline over a tinta fade, the source bottom left.
    body = `${photo("", "Foto utama · full bleed", "inset:0")}<div class="gelap" style="height:${u(900)}"></div>${logo}${tagSlot(tag(s.rubrik, badge))}
      ${fit(`left:${u(80)};right:${u(80)};top:${u(260)};bottom:${u(150)};justify-content:flex-end;color:#FFFFFA`, `<h1 class="judul" style="color:#FFFFFA">${headline}</h1>${summary ? `<p class="isi" style="margin-top:${u(28)};color:#E9E7DC">${esc(summary)}</p>` : ""}`)}
      ${source ? `<p class="sumber" style="position:absolute;left:${u(80)};right:${u(80)};bottom:${u(64)};color:#CFCDBF">${esc(sourceLine(source))}</p>` : ""}`;
  }

  return documentHtml(s, theme, `<main class="mk mk-${layout} mk-${type}${reels ? " mk-reels" : ""}" data-design="mokultur-kit" style="aspect-ratio:1080/${reels ? 1920 : 1440}">${body}</main>`, slots);
}

const sourceLine = (source: string) => (/^(sumber|via|foto|kredit)\b/i.test(source) ? source : `Sumber: ${source}`);

/** Hot Take's claim: a kuning card tilted −2° with a light line and a shadow in the rubrik colour. */
function claimCard(headline: string, shadow: string, line: string): string {
  const text = headline.trim();
  const quoted = !text || /^[“"«]/.test(text) ? text : `“${text}”`;
  return `<div class="klaim" style="border-color:${line};box-shadow:${u(14)} ${u(14)} 0 ${shadow}"><h1 class="judul" style="font-size:${t(92)};color:#141414">${quoted}</h1></div>`;
}

function logoHtml(s: MokulturKitStyle, input: MokulturKitInput, onPhoto: boolean, reels: boolean): string {
  const cls = reels ? "logo logo--reels" : "logo";
  if (s.logo === "brand") {
    const logos = brandLogos({ brand: input.brand || EMPTY_BRAND, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, "mokultur");
    if (logos[0]) return `<img class="${cls}" src="${esc(logos[0].src)}" alt="${esc(logos[0].alt)}">`;
  }
  const putih = s.logo === "putih" || (s.logo !== "utama" && onPhoto);
  return `<img class="${cls}" src="${putih ? MOKULTUR_LOGO_PUTIH : MOKULTUR_LOGO_UTAMA}" alt="Mokultur">`;
}

function documentHtml(s: MokulturKitStyle, theme: (typeof THEMES)[keyof typeof THEMES], main: string, slots: SlideSlots): string {
  const emphasis = s.emphasis === "italic"
    ? `font-style:italic;font-weight:900;background:none;color:inherit`
    : `font-style:normal;font-weight:900;background:#EEFF33;color:#141414;padding:0 .14em;margin:0 -.04em;-webkit-box-decoration-break:clone;box-decoration-break:clone`;
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${ARCHIVO_FONT_FACES}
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
  </style>${imageSlotHead(slots.on)}</head><body>${main}
  <script>(async()=>{try{await document.fonts.ready;if(${s.autoFit}){const boxes=[...document.querySelectorAll('.fitbox')];const over=()=>boxes.some(b=>{const i=b.firstElementChild;return i&&i.offsetHeight>b.clientHeight+1});let k=1;document.documentElement.style.removeProperty('--k');while(over()&&k>0.5){k=Math.round((k-0.03)*100)/100;document.documentElement.style.setProperty('--k',k);}}}finally{document.body.dataset.layoutReady='true';}})();</script></body></html>`;
}

// --- Reels cover (CoverPicker "Desain") ----------------------------------------------------------
/** The page style the kit's Reels cover is drawn with (its rubrik tag may change per cover). */
export function mokulturReelsCoverStyle(templateId: string, rubrik?: string): Record<string, any> {
  if (mokulturKitLayoutFor(templateId) !== "reels") throw new Error("Desain cover tidak dikenal.");
  return { mkLayout: "reels", mkRubrik: rubrik && rubrik in MOKULTUR_RUBRIKS ? rubrik : "berita", headline: { autoFit: true } };
}
