import { CLASSIC_PAGE_SLIDE_TYPES, IMAGE_BASE_SLIDE_TYPES, CLASSIC_WHITE_IMAGES } from "./classic-white";
import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { ARCHIVO_FLEX_FONT_FACE } from "./fonts/archivo-flex";
import { imageSlotHead, imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";
import type { WorkspaceBrand } from "./brand";
import { RUBRIK_NAME_MAX, TITLE_SIZE_LIMIT, designOverrideCss } from "./design-overrides";
import { editorialFontCss } from "./editorial-style";
import { LIGHT_EFFECTS_CSS, LINE_RISE, PLAIN_PAGE, filmGrain, fitTextScript, hexRgb, lightBeam, t, tiltedLine, u } from "./light-effects";

/**
 * The Cahaya family's renderer (see cahaya-templates.ts for the look and the choices): Berita (the
 * photo fades to black under a beam of light), Berita Kaca (the texts on frosted glass) and the
 * Tahukah Kamu carousel (cover, glass below or above the photo, one big number, the closing page).
 *
 * Fields: headline = the slide's title (slideEditorialCopy), summary = its second text (the work's
 * title, the key line, the page's text or the accounts), badge = a label or the episode number,
 * source = the line at the bottom, image = the one photo: the glass blurs the same picture with the
 * same crop. The number on a number page (content.nkNumber) is only ever a person's.
 */
export * from "./cahaya-templates";
import { CAHAYA_RUBRIKS, CAHAYA_TEMPLATES, creditLine, resolveCahayaStyle, type CahayaLayout, type CahayaStyle, type CahayaTheme } from "./cahaya-templates";

/** Registry entries (templateRegistry). The badge is a label or an episode number: it starts empty. */
export const CAHAYA_TEMPLATE_DEFINITIONS = CAHAYA_TEMPLATES.map((template) => ({
  ...CLASSIC_WHITE_IMAGES,
  id: template.id,
  slug: template.slug,
  name: template.name,
  dimensions: { width: 1080, height: 1440 },
  slideTypes: Object.fromEntries(Object.entries({ cover: IMAGE_BASE_SLIDE_TYPES.cover, ...(template.layout === "kyc" ? { textImage: IMAGE_BASE_SLIDE_TYPES.textImage, closing: CLASSIC_PAGE_SLIDE_TYPES.closing } : {}) })
    .map(([key, type]) => [key, { ...type, defaultContent: { ...(type.defaultContent || {}), ...("badge" in (type.defaultContent || {}) ? { badge: "" } : {}) } }])) as unknown as typeof CLASSIC_WHITE_IMAGES.slideTypes,
}));

export interface CahayaInput {
  layout?: CahayaLayout;
  slideType?: string;
  headline?: string;
  summary?: string;
  badge?: string;
  source?: string;
  imageUrl?: string;
  cropX?: number;
  cropY?: number;
  /** content.nkNumber: the big number of a number page, or a content page's own number. */
  numberText?: string;
  /** A content page's number among its carousel's content pages (cahayaItemNumber). */
  itemNumber?: number;
  slideNumber?: number;
  slideCount?: number;
  style?: Record<string, any>;
  imageSlots?: boolean;
  slideId?: string;
  logoUrl?: string;
  brand?: WorkspaceBrand;
  fontOrigin?: string;
}

const INK = "12,13,13";
const PAPER = "255,255,250";
const THEMES = {
  gelap: { surface: "#0C0D0D", ink: "#FFFFFA", grain: 0.5 },
  terang: { surface: "#FFFFFA", ink: "#141414", grain: 0.42 },
} as const;
const crop = (value?: number) => (Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50);

/** Where a page puts its photo and glass (px), and how the light theme brightens the two. */
interface Scene { photoTop: number; photoHeight: number; glass?: { side: "bawah" | "atas"; top: number; blurDark: string; blurLight: string }; filterDark?: string; filterLight: string }
const SCENES = {
  berita: { photoTop: -60, photoHeight: 1440, filterLight: "brightness(1.18)" },
  kyc: { photoTop: -110, photoHeight: 1440, filterLight: "brightness(1.08)" },
  kaca: { photoTop: 0, photoHeight: 960, glass: { side: "bawah", top: 828, blurDark: ".4", blurLight: "1.6" }, filterDark: "contrast(1.12) brightness(.92)", filterLight: "contrast(1.05) brightness(1.08)" },
  bawah: { photoTop: 0, photoHeight: 820, glass: { side: "bawah", top: 696, blurDark: ".5", blurLight: "2.2" }, filterLight: "brightness(1.12)" },
  atas: { photoTop: 470, photoHeight: 970, glass: { side: "atas", top: 492, blurDark: ".4", blurLight: "1.6" }, filterLight: "brightness(1.12)" },
} satisfies Record<string, Scene>;

const wash = (background: string, box = "top:0;height:100%") => `<div class="lapis" aria-hidden="true" style="${box};background:${background}"></div>`;
const topShade = (theme: CahayaTheme) => (theme === "gelap" ? `rgba(${INK},.68) 0%,rgba(${INK},.4) 11%,rgba(${INK},0) 24%` : `rgba(${INK},.62) 0%,rgba(${INK},.36) 11%,rgba(${INK},0) 24%`);

export function renderCahayaHtml(input: CahayaInput): string {
  const s = resolveCahayaStyle(input.style, input.layout);
  const style = input.style || {};
  const theme = THEMES[s.theme];
  const dark = s.theme === "gelap";
  const rubrik = CAHAYA_RUBRIKS[s.rubrik];
  const colours = rubrik[s.theme];
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const type = ["textImage", "closing"].includes(input.slideType || "") ? input.slideType! : "cover";
  const kind = type === "closing" ? "penutup" : type === "textImage" ? s.page : s.layout;
  const headline = formatEditorialText(input.headline ?? "");
  const summary = (input.summary || "").trim();
  const badge = (input.badge || "").trim();
  const source = (input.source || "").trim();
  const number = (input.numberText || "").trim();

  // --- Picture and light, back to front -----------------------------------------------------------
  const scene: Scene | null = kind in SCENES ? SCENES[kind as keyof typeof SCENES] : null;
  const position = `object-position:${crop(input.cropX)}% ${crop(input.cropY)}%`;
  const beam = (top: number, opacity = 1) => lightBeam({ top, theme: s.theme, glow: hexRgb(colours.glow), line: hexRgb("line" in colours ? colours.line : colours.bar), opacity });
  const layers: string[] = [];
  if (scene) {
    const box = `top:${u(scene.photoTop)};height:${u(scene.photoHeight)}`;
    const filter = dark ? scene.filterDark : scene.filterLight;
    layers.push(`<div class="photo${input.imageUrl ? "" : " empty"}"${slideSlotAttrs(slots, "image", "Gambar utama", !input.imageUrl)} style="${box}">${input.imageUrl
      ? `<img src="${esc(input.imageUrl)}" alt="" style="${position}${filter ? `;filter:${filter}` : ""}">`
      : slots.on ? imageSlotPlaceholder(true, scene.glass?.side === "atas" ? `left:0;right:0;top:${u(180)};bottom:${u(190)}` : `left:0;right:0;top:0;height:${u(Math.min(scene.photoHeight, 900))}`, "lg") : ""}</div>`);
  } else layers.push(wash(PLAIN_PAGE[s.theme]));

  // The page under the title: black (or white) from the line down on a page without glass.
  if (kind === "berita" || kind === "kyc") {
    const at = kind === "berita" ? { clear: 44, deep: 67, alpha: 0.9, top: 828 } : { clear: 42, deep: 65, alpha: 0.88, top: 798 };
    if (dark) layers.push(wash(`linear-gradient(180deg,${topShade("gelap")},rgba(${INK},0) ${at.clear}%,rgba(${INK},${at.alpha}) ${at.deep}%,rgba(${INK},.99) 80%)`), beam(at.top - 309));
    else layers.push(
      wash(`linear-gradient(174.6deg,rgba(${PAPER},.9) ${u(100)},#FFFFFA ${u(220)})`, `top:${u(at.top)};height:${u(1440 - at.top)};clip-path:polygon(0 ${u(LINE_RISE)},100% 0,100% 100%,0 100%)`),
      beam(at.top - 309),
      tiltedLine({ top: at.top, width: 4, background: `linear-gradient(90deg,${colours.bar} 0%,#FFFFFA 50%,${colours.bar} 100%)` }),
    );
  } else if (scene?.glass) {
    const { side, top, blurDark, blurLight } = scene.glass;
    const below = side === "bawah";
    if (dark) layers.push(wash(below ? `linear-gradient(180deg,${topShade("gelap")})` : `linear-gradient(180deg,rgba(${INK},0) 66%,rgba(${INK},.82) 86%,rgba(${INK},.94) 100%)`));
    else if (!below) layers.push(wash(`linear-gradient(180deg,rgba(${PAPER},0) 76%,rgba(${PAPER},.9) 85%,#FFFFFA 91%)`));
    const clip = below ? `polygon(0 ${u(top + LINE_RISE)},100% ${u(top)},100% 100%,0 100%)` : `polygon(0 0,100% 0,100% ${u(top)},0 ${u(top + LINE_RISE)})`;
    const area = `top:${u(below ? top : 0)};height:${u(below ? 1440 - top : top + LINE_RISE)}`;
    const film = dark
      ? (below
        ? wash(`linear-gradient(180deg,rgba(${INK},0) 0%,rgba(${INK},.5) 62%,rgba(${INK},.72) 100%)`, area) + wash(`linear-gradient(174.6deg,rgba(${PAPER},.17) 0,rgba(${PAPER},.04) ${u(170)},rgba(${PAPER},0) ${u(280)})`, `top:${u(top)};height:${u(340)}`)
        : wash(`linear-gradient(354.6deg,rgba(${PAPER},.14) 0,rgba(${PAPER},.02) ${u(170)},rgba(${PAPER},0) ${u(260)})`, `top:${u(top - 198)};height:${u(300)}`))
      : wash(`linear-gradient(${below ? 174.6 : 354.6}deg,rgba(${PAPER},.46) ${u(below ? 70 : 60)},rgba(${PAPER},.74) ${u(330)},rgba(${PAPER},.88) ${u(below ? 640 : 560)})`, area);
    layers.push(
      `<div class="kaca" aria-hidden="true" style="clip-path:${clip}"><div class="kaca__foto" style="filter:blur(${u(46)}) brightness(${dark ? blurDark : blurLight}) saturate(${dark ? "1.15" : "1.6"})">${input.imageUrl ? `<img src="${esc(input.imageUrl)}" alt="" style="${position}">` : ""}</div>${film}</div>`,
      dark
        ? tiltedLine({ top, width: 3, background: `linear-gradient(90deg,rgba(${PAPER},.35) 0%,${colours.bar} 60%,rgba(${PAPER},.92) 82%,${colours.bar} 100%)` })
        : tiltedLine({ top, width: 4, background: `linear-gradient(90deg,#FFFFFA 0%,${colours.bar} 45%,#FFFFFA 78%,${colours.bar} 100%)` }),
    );
    // A single post's glass has the line alone; a carousel's pages carry a little of the beam on.
    if (kind !== "kaca") layers.push(beam(top - 309, dark ? 0.55 : 0.7));
  } else layers.push(beam(kind === "penutup" ? 81 : 285));

  const mascot = kind === "penutup" && s.mascot && input.brand?.mascotUrl ? input.brand.mascotUrl : "";
  if (mascot) layers.push(`<img class="maskot" src="${esc(mascot)}" alt="">`);
  if (mascot && dark) layers.push(wash(`linear-gradient(180deg,rgba(${INK},0) 80%,rgba(${INK},.8) 100%)`));
  layers.push(filmGrain({ width: 1080, height: 1440, opacity: theme.grain }));
  // Light pages darken the top of the photo over the grain, so the logo and the strip stay readable.
  const photoOnTop = Boolean(scene) && kind !== "atas";
  if (!dark && photoOnTop) layers.push(wash(`linear-gradient(180deg,${topShade("terang")})`));

  // --- Logo, strip and texts ------------------------------------------------------------------------
  const rubrikName = typeof style.chRubrikName === "string" && style.chRubrikName.trim() ? style.chRubrikName.trim().slice(0, RUBRIK_NAME_MAX) : rubrik.name;
  const label = type === "cover"
    ? `${rubrikName}${badge ? (s.rubrik === "kyc" ? ` #${badge.replace(/^#/, "")}` : ` · ${badge}`) : ""}`
    : input.slideCount ? `${input.slideNumber || 1}/${input.slideCount}` : rubrikName;
  const strip = style.categoryVisible === false ? "" : `<div class="strip${!dark && photoOnTop ? " strip--foto" : ""}"><span class="category">${esc(label)}</span><i style="background:${colours.bar}"></i></div>`;
  const logoOnDark = s.logo === "putih" || (s.logo === "auto" && (dark || photoOnTop));
  const logoSrc = style.logoVisible === false || !input.logoUrl ? "" : (logoOnDark && input.brand?.primaryLogoDarkUrl) || input.logoUrl;
  const logo = logoSrc ? `<img class="logo" src="${esc(logoSrc)}" alt="${esc(input.brand?.primaryLogoName || input.brand?.name || "")}">` : "";

  const box = (place: string, inner: string, cls = "") => `<div class="kotak${cls}" data-fit data-above${cls.includes("kotak--bawah") ? `="bawah"` : ""} style="${place}"><div>${inner}</div></div>`;
  const title = (cls: string, size: number) => `<h1 class="hl headline ${cls}" style="font-size:${t(size)}">${headline}</h1>`;
  const body = summary ? `<p class="isi sm summary">${esc(summary)}</p>` : "";
  const footer = (left: string, right: string, from = 80) => (left || right ? `<div class="kaki" style="left:${u(from)}">${left || "<span></span>"}${right}</div>` : "");
  const credit = (text: string) => (text ? `<span class="kredit src source">${esc(text)}</span>` : "");

  let copy = "";
  if (kind === "berita") {
    copy = box(`left:${u(80)};right:${u(40)};top:${u(986)};height:${u(320)}`, title("cahaya", 138))
      + footer(summary ? `<span class="karya sm summary">${esc(summary)}</span>` : "", credit(creditLine(source)));
  } else if (kind === "kaca") {
    copy = box(`left:${u(80)};right:${u(40)};top:${u(1002)};height:${u(270)}`, title("kaca-judul", 92))
      + footer(summary ? `<span class="info${dark ? "" : " info--stabilo"} sm summary"${dark ? ` style="color:#EEFF33"` : ""}>${esc(summary)}</span>` : "", credit(source));
  } else if (kind === "kyc") {
    copy = box(`left:${u(80)};right:${u(40)};top:${u(956)};height:${u(412)}`, title("cahaya", 128));
  } else if (kind === "bawah" || kind === "atas") {
    const own = number || String(Math.max(1, input.itemNumber ?? (input.slideNumber || 2) - 1));
    const top = kind === "bawah" ? 868 : 226;
    copy = `<div class="kotak" data-fit style="left:${u(70)};width:${u(222)};top:${u(top)};height:${u(230)}"><div class="nomor"><span>${esc(own)}</span></div></div>`;
    copy += kind === "bawah"
      ? box(`left:${u(300)};right:${u(80)};top:${u(872)};height:${u(source ? 440 : 490)}`, title("kaca-judul", 78) + body, " kotak--kolom")
      : box(`left:${u(300)};right:${u(40)};top:${u(230)};height:${u(246)}`, title("kaca-judul", 78)) + (body ? box(`left:${u(80)};right:${u(80)};top:${u(1170)};bottom:${u(source ? 126 : 72)}`, body, " kotak--bawah") : "");
    copy += footer(credit(creditLine(source)), "", kind === "bawah" ? 300 : 80);
  } else if (kind === "angka") {
    copy = box(`left:${u(80)};right:${u(40)};top:${u(226)};height:${u(330)}`, title("cahaya", 104));
    if (number) copy += `<div class="kotak" data-fit style="left:${u(58)};right:${u(40)};top:${u(718)};height:${u(481)}"><div class="angka"><span>${esc(number)}</span></div></div>`;
    else if (slots.on) copy += `<p class="kosong" style="left:${u(80)};top:${u(860)}">Isi angkanya di panel Teks</p>`;
    copy += (body ? box(`left:${u(80)};right:${u(80)};top:${u(1160)};bottom:${u(source ? 126 : 72)}`, body, " kotak--bawah isi--rata") : "") + footer(credit(creditLine(source)), "");
  } else {
    const accounts = summary || input.brand?.instagram || "";
    const note = source || (input.brand?.tiktok ? `Di TikTok: ${input.brand.tiktok}` : "");
    copy = box(`left:${u(80)};right:${u(40)};top:${u(214)};height:${u(166)}`, headline ? title("cahaya", 104) : `<h1 class="hl headline cahaya" style="font-size:${t(104)}">Ikuti kami</h1>`)
      + (accounts ? box(`left:${u(74)};right:${u(40)};top:${u(516)};height:${u(mascot ? 330 : 640)}`, `<p class="akun cahaya sm summary" style="font-size:${t(158)}">${esc(accounts).replace(/\r?\n/g, "<br>")}</p>`) : "")
      + (note ? `<p class="catatan src source" style="width:${u(mascot ? 270 : 920)}">${esc(note)}</p>` : "");
  }

  return documentHtml(s, `<main class="ch ch-${kind} ch-${s.theme}" data-design="cahaya" data-adaptive-frame style="aspect-ratio:1080/1440">${layers.join("")}${logo}${strip}${copy}</main>`, slots, style, input.fontOrigin);
}

/** What the editor's controls change here (designOverrideCss). */
const SELECTORS = { headline: ".hl", summary: ".sm", source: ".src", category: ".strip .category", logo: ".logo", text: ".kotak" } as const;

function documentHtml(s: CahayaStyle, main: string, slots: SlideSlots, style: Record<string, any>, fontOrigin = ""): string {
  const theme = THEMES[s.theme];
  const overrides = designOverrideCss(style, SELECTORS, { emphasisBlock: s.theme === "terang", maxTitle: TITLE_SIZE_LIMIT, ownFonts: ["archivo"] });
  const logoScale = Number.isFinite(Number(style.logoScale)) ? Math.max(0.4, Math.min(1.8, Number(style.logoScale))) : 1;
  const custom = [
    logoScale !== 1 ? `.logo{height:${u(96 * logoScale)}}` : "",
    style.logoPosition === "center" ? `.logo{left:50%;transform:translateX(-50%)}` : "",
    // The strip changes sides with the logo.
    style.logoPosition === "right" ? `.logo{left:auto;right:${u(80)}}.strip{right:auto;left:${u(80)};flex-direction:row-reverse}` : "",
    style.mediaFit === "contain" ? `.photo img{object-fit:contain}` : "",
  ].filter(Boolean).join("\n");
  // The one key word: yellow letters on dark pages, a yellow block behind it on light ones.
  const emphasis = s.theme === "gelap" ? "color:#EEFF33" : "background:#EEFF33;padding:0 .1em;margin:0 -.04em;-webkit-box-decoration-break:clone;box-decoration-break:clone";
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${ARCHIVO_FLEX_FONT_FACE}${overrides.editorialFonts ? editorialFontCss(fontOrigin) : ""}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:'Archivo Flex','Arial Narrow',Arial,sans-serif}
  main{position:relative;width:100%;overflow:hidden;background:${theme.surface};color:${theme.ink};font-synthesis:none}
  h1,p{margin:0}
  .photo,.lapis,.kaca{position:absolute;left:0;width:100%}
  .photo{overflow:hidden}
  .photo img,.kaca__foto img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .photo.empty{background:linear-gradient(150deg,#5E6268 0%,#33363A 55%,#1B1D1F 100%)}
  .lapis,.kaca{pointer-events:none}
  .kaca{top:0;height:100%;overflow:hidden}
  .kaca__foto{position:absolute;left:${u(-90)};top:${u(-90)};width:${u(1260)};height:${u(1620)};background:#5E6268}
  ${LIGHT_EFFECTS_CSS}
  .maskot{position:absolute;left:${u(400)};top:${u(800)};width:${u(670)};height:${u(670)};object-fit:contain;object-position:50% 100%}
  .logo{position:absolute;left:${u(80)};top:${u(80)};height:${u(96)};width:auto}
  .strip{position:absolute;right:${u(80)};top:0;height:${u(157)};display:flex;align-items:flex-end;gap:${u(18)}}
  .strip--foto{color:#FFFFFA}
  .strip .category{padding-bottom:${u(6)};font-weight:500;font-size:${u(30)};line-height:1;font-stretch:110%;white-space:nowrap}
  .strip i{width:${u(5)};height:${u(157)}}
  .kotak{position:absolute}
  .kotak--bawah{display:flex;flex-direction:column;justify-content:flex-end}
  .hl{overflow-wrap:break-word;text-wrap:balance}
  .hl strong,.hl em{font-weight:inherit;font-style:normal;${emphasis}}
  .cahaya{font-stretch:88%;font-weight:300;letter-spacing:-.045em;line-height:1}
  .kaca-judul{font-stretch:112%;font-weight:500;letter-spacing:-.035em;line-height:1.04}
  .nomor,.angka{font-stretch:88%;font-weight:200;line-height:.8;white-space:nowrap}
  .nomor{font-size:${t(270)};letter-spacing:-.045em}
  .angka{font-size:${t(600)};letter-spacing:-.07em}
  .isi{font-weight:400;font-size:${t(38)};line-height:1.34;white-space:pre-line}
  .kotak--kolom .isi{margin-top:${u(35.76)};line-height:1.36}
  .isi--rata .isi{text-wrap:balance}
  .kaki{position:absolute;right:${u(80)};bottom:${u(72)};display:flex;justify-content:space-between;align-items:baseline;gap:${u(24)}}
  .kredit{font-weight:400;font-size:${u(27)};line-height:1.2}
  .karya,.info{font-stretch:112%;font-weight:500;letter-spacing:-.03em;line-height:1.1}
  .karya{font-size:${u(32)}}
  .info{font-size:${u(50)}}
  .info--stabilo{line-height:1;background:#EEFF33;padding:.16em .3em .2em;margin:-.16em 0 -.2em}
  .akun{white-space:nowrap}
  .catatan{position:absolute;left:${u(80)};bottom:${u(72)};font-weight:400;font-size:${u(30)};line-height:1.34;white-space:pre-line}
  .kosong{position:absolute;padding:${u(18)} ${u(28)};border:${u(3)} dashed currentColor;border-radius:${u(14)};font-weight:500;font-size:${u(34)};line-height:1.2;opacity:.75}
  ${custom}
  ${overrides.css}
  </style>${imageSlotHead(slots.on)}</head><body>${main}
  ${fitTextScript(s.autoFit)}</body></html>`;
}

/**
 * The type and colours a page draws with, as editorial text styles: the editor shows these until a
 * person changes one. Sizes and letter spacing are export px.
 */
export function cahayaTextDefaults(style: Record<string, any> | undefined, layoutFallback: CahayaLayout, slideType = "cover") {
  const s = resolveCahayaStyle(style, layoutFallback);
  const ink = THEMES[s.theme].ink;
  const kind = slideType === "closing" ? "penutup" : slideType === "textImage" ? s.page : s.layout;
  const glass = kind === "kaca" || kind === "bawah" || kind === "atas";
  const size = ({ berita: 138, kaca: 92, kyc: 128, bawah: 78, atas: 78, angka: 104, penutup: 104 } as const)[kind];
  const font = "archivo" as const;
  const second = kind === "kaca" ? { size: 50, weight: 500, color: s.theme === "gelap" ? "#EEFF33" : ink, height: 1.1, spacing: -1.5 }
    : kind === "berita" ? { size: 32, weight: 500, color: ink, height: 1.1, spacing: -1 }
    : kind === "penutup" ? { size: 158, weight: 300, color: ink, height: 1, spacing: -6 }
    : { size: 38, weight: 400, color: ink, height: 1.35, spacing: 0 };
  return {
    logoPosition: "left" as const,
    headline: {
      fontFamily: font, fontSize: size, fontWeight: glass ? 500 : 300, color: ink, lineHeight: glass ? 1.04 : 1, letterSpacing: Math.max(-6, +(size * (glass ? -0.035 : -0.045)).toFixed(1)),
      textAlign: "left" as const, emphasisColor: s.theme === "gelap" ? "#EEFF33" : ink, emphasisBackgroundEnabled: s.theme === "terang", emphasisBackgroundColor: "#EEFF33", autoFit: true,
    },
    summary: { fontFamily: font, fontSize: second.size, fontWeight: second.weight, color: second.color, lineHeight: second.height, letterSpacing: second.spacing, textAlign: "left" as const },
    source: { fontFamily: font, fontSize: kind === "penutup" ? 30 : 27, fontWeight: 400, color: ink, letterSpacing: 0, textAlign: "left" as const },
    category: { fontFamily: font, fontSize: 30, fontWeight: 500, color: ink, backgroundColor: CAHAYA_RUBRIKS[s.rubrik][s.theme].bar, backgroundEnabled: false, backgroundRadius: 0, letterSpacing: 0, textAlign: "right" as const },
    backgroundColor: THEMES[s.theme].surface,
  };
}
