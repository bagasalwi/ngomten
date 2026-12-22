import { CLASSIC_PAGE_SLIDE_TYPES, CLASSIC_WHITE_IMAGES, IMAGE_BASE_SLIDE_TYPES } from "./classic-white";
import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { creditLine, familyRows } from "./cahaya-templates";
import { ARCHIVO_FLEX_FONT_FACE } from "./fonts/archivo-flex";
import { JERSEY_10_FONT_FACE } from "./fonts/jersey-10";
import { imageSlotHead, imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";
import { brandMascot, type WorkspaceBrand } from "./brand";
import { RUBRIK_NAME_MAX, TITLE_SIZE_LIMIT, designOverrideCss } from "./design-overrides";
import { editorialFontCss } from "./editorial-style";
import { fitTextScript, t, u } from "./light-effects";

/**
 * The Arcade family's renderer (see arcade-templates.ts for the look): Berita is a role-playing
 * game's dialog box over the photo, with the game's name on the speaker label.
 *
 * Fields: headline = the dialog text, summary = the name on the label, badge = the line at the
 * bottom left (an event), source = the credit at the bottom right, image = the photo. The logo is
 * the workspace's own Arcade logo (brand.arcadeLogoUrl), else its main logo. The other screens are
 * in arcade-layouts.ts.
 */
export * from "./arcade-templates";
export { pixelDissolve } from "./arcade-parts";
import { ARCADE_RUBRIKS, ARCADE_TEMPLATES, arcadeKind, pixelIconPath, resolveArcadeStyle, type ArcadeKind, type ArcadeLayout } from "./arcade-templates";
import { ARCADE_DRAWINGS } from "./arcade-layouts";
import { INK, crop, pixelBorder, pixels, type ArcadeDrawing } from "./arcade-parts";

/** Registry entries (templateRegistry): the badge starts empty. */
export const ARCADE_TEMPLATE_DEFINITIONS = ARCADE_TEMPLATES.map((template) => ({
  ...CLASSIC_WHITE_IMAGES,
  id: template.id,
  slug: template.slug,
  name: template.name,
  dimensions: { ...template.dimensions },
  slideTypes: {
    cover: { ...IMAGE_BASE_SLIDE_TYPES.cover, defaultContent: { ...IMAGE_BASE_SLIDE_TYPES.cover.defaultContent, badge: "" } },
    ...(template.modes[0] === "carousel" ? { textImage: IMAGE_BASE_SLIDE_TYPES.textImage, closing: CLASSIC_PAGE_SLIDE_TYPES.closing } : {}),
  } as unknown as typeof CLASSIC_WHITE_IMAGES.slideTypes,
}));

export interface ArcadeInput {
  layout?: ArcadeLayout;
  slideType?: string;
  headline?: string;
  summary?: string;
  badge?: string;
  source?: string;
  imageUrl?: string;
  cropX?: number;
  cropY?: number;
  /** Versus: the photo on the right. */
  secondaryImageUrl?: string;
  secondaryCropX?: number;
  secondaryCropY?: number;
  /** content.nkNumber (a person's score or number), content.nkExtra and content.stats ({ value, label } rows). */
  numberText?: string;
  extra?: string;
  stats?: unknown;
  /** A level's number (arcadeItemNumber) and the page's place in the carousel. */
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

/** The pixel face's sizes under the full title, as shares of 168 px: 130.67, 112, 93.33, 74.67 and 56. */
const TITLE_STEPS = "1,.7778,.6667,.5556,.4444,.3333";

export function renderArcadeHtml(input: ArcadeInput): string {
  const s = resolveArcadeStyle(input.style, input.layout);
  const style = input.style || {};
  const rubrik = ARCADE_RUBRIKS[s.rubrik];
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const headline = formatEditorialText(input.headline ?? "");
  const name = (input.summary || "").trim();
  const badge = (input.badge || "").trim();
  const source = creditLine((input.source || "").trim());

  const photo = `<div class="photo${input.imageUrl ? "" : " empty"}"${slideSlotAttrs(slots, "image", "Gambar utama", !input.imageUrl)}>${input.imageUrl
    ? `<img src="${esc(input.imageUrl)}" alt="" style="object-position:${crop(input.cropX)}% ${crop(input.cropY)}%">`
    : slots.on ? imageSlotPlaceholder(true, `left:0;right:0;top:${u(90)};height:${u(800)}`, "lg") : ""}</div>`;

  const own = style.logoVisible === false ? "" : input.brand?.arcadeLogoUrl || "";
  const main = style.logoVisible === false ? "" : (input.logoUrl && input.brand?.primaryLogoDarkUrl) || input.logoUrl || "";
  const logo = own ? `<img class="logo logo--arcade" src="${esc(own)}" alt="">`
    : main ? `<img class="logo" src="${esc(main)}" alt="${esc(input.brand?.primaryLogoName || input.brand?.name || "")}">` : "";

  const type = ["textImage", "closing"].includes(input.slideType || "") ? input.slideType! : "cover";
  const kind = arcadeKind({ ...style, arLayout: s.layout }, type);
  const drawing: ArcadeDrawing | undefined = ARCADE_DRAWINGS[kind]?.({
    s, slots, tile: rubrik.tile, headline, summary: name, badge, source: (input.source || "").trim(), extra: (input.extra || "").trim(), number: (input.numberText || "").trim(),
    rows: (max) => familyRows(input.stats, max), brand: input.brand,
    photos: {
      main: { url: input.imageUrl || "", x: input.cropX, y: input.cropY, slot: "image", label: "Gambar utama" },
      second: { url: input.secondaryImageUrl || "", x: input.secondaryCropX, y: input.secondaryCropY, slot: "secondaryImage", label: "Gambar kedua" },
    },
    itemNumber: input.itemNumber ?? (input.slideNumber || 2) - 1, slideNumber: input.slideNumber || 1, slideCount: input.slideCount || 1,
    mascot: (pose) => (s.mascot ? brandMascot(input.brand, s.pose || pose) : ""), mascotName: input.brand?.mascotName || "",
  });
  const rubrikName = typeof style.arRubrikName === "string" && style.arRubrikName.trim() ? style.arRubrikName.trim().slice(0, RUBRIK_NAME_MAX) : rubrik.name;
  const strip = style.categoryVisible === false ? "" : `<div class="tanda"><span class="category">${esc(rubrikName)}${drawing && kind === "stage" && badge ? ` #${esc(badge.replace(/^#/, ""))}` : ""}</span><i style="background:${rubrik.tile};${pixelBorder(rubrik.tile)}">${pixels(pixelIconPath(rubrik.icon), "8 8", 40, 40, "#141414")}</i></div>`;

  if (drawing) {
    const centred = drawing.reels ? logo.replace('class="logo', 'class="logo logo--tengah') : logo;
    const tag = drawing.reels ? "" : drawing.tag ?? strip;
    return documentHtml(`<main class="ar ar-${kind}" data-design="arcade" data-adaptive-frame style="aspect-ratio:1080/${drawing.reels ? 1920 : 1440}">${drawing.layers}${centred}${tag}${drawing.copy}</main>`, slots, style, s.autoFit, input.fontOrigin, drawing);
  }

  const dialog = `<div class="dialog"></div>
    <div class="isi" data-fit data-steps="${TITLE_STEPS}"><div><h1 class="hl headline">${headline}</h1></div></div>
    ${name ? `<div class="label" data-fit><div><span class="nama sm summary">${esc(name)}</span></div></div>` : ""}
    <div class="kursor">${pixels("M0 0h7v1h-7zM1 1h5v1h-5zM2 2h3v1h-3zM3 3h1v1h-1z", "7 4", 56, 32, "#EEFF33")}</div>`;
  const footer = badge || source ? `<div class="kaki" data-fit><div><span class="asal">${esc(badge)}</span><span class="src source">${esc(source)}</span></div></div>` : "";

  const main_ = `<main data-design="arcade" data-adaptive-frame style="aspect-ratio:1080/1440">${photo}<div class="redup" aria-hidden="true"></div><div class="redup redup--bawah" aria-hidden="true"></div>${logo}${strip}${dialog}${footer}</main>`;
  return documentHtml(main_, slots, style, s.autoFit, input.fontOrigin);
}

/** What the editor's controls change here (designOverrideCss). */
const SELECTORS = { headline: ".hl", summary: ".sm", source: ".src", category: ".tanda .category", logo: ".logo", text: ".isi,.dialog,.label,.kursor" } as const;
const SCREEN_SELECTORS = { ...SELECTORS, text: ".teks,.label" } as const;

function documentHtml(main: string, slots: SlideSlots, style: Record<string, any>, autoFit: boolean, fontOrigin = "", drawing?: ArcadeDrawing): string {
  const overrides = designOverrideCss(style, drawing ? SCREEN_SELECTORS : SELECTORS, { maxTitle: TITLE_SIZE_LIMIT, ownFonts: ["jersey-10"] });
  const logoScale = Number.isFinite(Number(style.logoScale)) ? Math.max(0.4, Math.min(1.8, Number(style.logoScale))) : 1;
  const custom = [
    logoScale !== 1 ? (drawing?.reels ? `.logo--tengah{width:${u(300 * logoScale)};left:${u(540 - 150 * logoScale)}}` : `.logo{height:${u(80 * logoScale)}}.logo--arcade{width:${u(240 * logoScale)};height:auto}`) : "",
    style.logoPosition === "right" && !drawing?.reels ? `.logo{left:auto;right:${u(80)}}.tanda{right:auto;left:${u(80)};flex-direction:row-reverse}` : "",
    style.mediaFit === "contain" ? `.photo img{object-fit:contain}` : "",
  ].filter(Boolean).join("\n");
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${JERSEY_10_FONT_FACE}${ARCHIVO_FLEX_FONT_FACE}${overrides.editorialFonts ? editorialFontCss(fontOrigin) : ""}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:'Archivo Flex','Arial Narrow',Arial,sans-serif}
  main{position:relative;width:100%;overflow:hidden;background:#0C0D0D;color:#FFFFFA;font-synthesis:none}
  h1{margin:0}
  .photo{position:absolute;left:0;top:${u(-90)};width:100%;height:${u(1530)};overflow:hidden}
  .photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .photo.empty{background:linear-gradient(150deg,#5E6268 0%,#33363A 55%,#1B1D1F 100%)}
  .redup{position:absolute;left:0;top:0;width:100%;height:${u(360)};background:linear-gradient(180deg,rgba(${INK},.78) 0%,rgba(${INK},.45) 60%,rgba(${INK},0) 100%);pointer-events:none}
  .redup--bawah{top:${u(700)};height:${u(740)};background:linear-gradient(180deg,rgba(${INK},0) 0%,rgba(${INK},.9) 100%)}
  .logo{position:absolute;left:${u(80)};top:${u(72)};height:${u(80)};width:auto}
  .logo--arcade{width:${u(240)};height:auto}
  .tanda{position:absolute;right:${u(88)};top:${u(80)};display:flex;align-items:center;gap:${u(28)}}
  .tanda .category{font-family:'Jersey 10',monospace;font-weight:400;font-size:${u(56)};line-height:1;white-space:nowrap}
  .tanda i{display:flex;align-items:center;justify-content:center;flex:none;width:${u(48)};height:${u(48)}}
  .dialog{position:absolute;left:${u(72)};top:${u(840)};width:${u(936)};height:${u(472)};background:#0C0D0D;${pixelBorder("#FFFFFA")}}
  .isi{position:absolute;left:${u(120)};top:${u(912)};width:${u(840)};height:${u(390)}}
  .hl{font-family:'Jersey 10',monospace;font-weight:400;font-size:${t(168)};line-height:.74;overflow-wrap:break-word}
  .hl strong,.hl em{font-weight:inherit;font-style:normal;color:#EEFF33}
  .label{position:absolute;left:${u(112)};top:${u(808)};width:${u(856)};height:${u(56)}}
  .label>div{height:${u(56)}}
  .nama{display:inline-block;height:${u(56)};padding:0 ${u(20)};background:#EEFF33;${pixelBorder("#EEFF33")};color:#141414;font-family:'Jersey 10',monospace;font-weight:400;font-size:${t(56)};line-height:${u(56)};white-space:nowrap}
  .kursor{position:absolute;left:${u(920)};top:${u(1250)}}
  .kaki{position:absolute;left:${u(80)};right:${u(80)};bottom:${u(52)};height:${u(60)};display:flex;align-items:flex-end}
  .kaki>div{display:flex;justify-content:space-between;align-items:flex-end;gap:${u(24)};width:100%;font-weight:500;font-size:${t(27)};line-height:1.2;color:rgba(255,255,250,.82)}
  ${drawing ? screenCss(drawing) : ""}${custom}
  ${overrides.css}
  </style>${imageSlotHead(slots.on)}</head><body>${main}
  ${fitTextScript(autoFit)}</body></html>`;
}

/** Styles only the screens of arcade-layouts.ts use. */
const screenCss = (drawing: ArcadeDrawing) => `p{margin:0}
  main{font-family:'Jersey 10',monospace;font-weight:400}
  .larut,.padat,.kertas,.kertas__cahaya{position:absolute;left:0;width:100%;pointer-events:none}
  .padat{background:#0C0D0D}
  .kertas{top:0;height:100%;background:repeating-linear-gradient(0deg,rgba(255,255,250,.05) 0 ${u(2)},transparent ${u(2)} ${u(48)}),repeating-linear-gradient(90deg,rgba(255,255,250,.05) 0 ${u(2)},transparent ${u(2)} ${u(48)})}
  .tokoh{position:absolute;object-fit:contain;object-position:50% 100%;pointer-events:none}
  .logo--tengah,.logo--tengah.logo--arcade{left:${u(390)};top:${u(264)};width:${u(300)};height:auto}
  .panel{position:absolute;background:#0C0D0D;${pixelBorder("#FFFFFA")}}
  .kotak{position:absolute}.tengah{text-align:center}
  .bingkai{padding:${u(8)};background:#0C0D0D;${pixelBorder("#FFFFFA")}}
  .bar{position:relative}.bar i{position:absolute;top:0;height:100%}
  .pojok{position:absolute;right:${u(80)};top:${u(84)};font-size:${u(93.33)};line-height:.74;white-space:nowrap}
  .sumber,.kaki{font-family:'Archivo Flex','Arial Narrow',Arial,sans-serif}
  .sumber{position:absolute;font-weight:500;font-size:${u(27)};line-height:normal;color:rgba(255,255,250,.82)}
  .maju{position:absolute;left:${u(80)};right:${u(80)};bottom:${u(56)};display:flex;align-items:center;gap:${u(24)};font-size:${u(56)};line-height:1}
  .kosong{position:absolute;padding:${u(18)} ${u(28)};border:${u(4)} dashed currentColor;font-size:${u(56)};line-height:.8;opacity:.75}
  ${drawing.css || ""}
  `;

/** The type and colours a page draws with, as editorial text styles (what the editor shows until a person changes one). */
/** Every screen's title and second text as drawn, px of a 1080-wide page. */
const TEXT_SIZE: Record<ArcadeKind, readonly [title: number, second: number]> = {
  dialog: [168, 56], rilis: [56, 410.67], versus: [112, 56], ulasan: [93.33, 32], hottake: [205.33, 74.67], tanya: [130.67, 34], polling: [168, 56], stage: [177.33, 84], reels: [168, 93.33], "reels-maskot": [158.67, 56],
  "stage-level": [130.67, 38], "stage-data": [112, 42], "stage-penutup": [354.67, 102.67],
};
const READING: readonly ArcadeKind[] = ["ulasan", "tanya", "stage-level", "stage-data"];
export function arcadeTextDefaults(style: Record<string, any> | undefined, slideType = "cover") {
  const s = resolveArcadeStyle(style), kind = arcadeKind(style, slideType), [size, second] = TEXT_SIZE[kind];
  const pixel = "jersey-10" as const;
  return {
    logoPosition: "left" as const,
    headline: { fontFamily: pixel, fontSize: Math.round(size), fontWeight: 400, color: "#FFFFFA", lineHeight: 0.8, letterSpacing: 0, textAlign: "left" as const, emphasisColor: "#EEFF33", emphasisBackgroundEnabled: false, emphasisBackgroundColor: "#EEFF33", autoFit: true },
    summary: { fontFamily: READING.includes(kind) ? "archivo" as const : pixel, fontSize: Math.round(second), fontWeight: READING.includes(kind) ? 500 : 400, color: kind === "dialog" ? "#141414" : "#FFFFFA", lineHeight: 1, letterSpacing: 0, textAlign: "left" as const },
    source: { fontFamily: "archivo" as const, fontSize: 27, fontWeight: 500, color: "#FFFFFA", letterSpacing: 0, textAlign: "right" as const },
    category: { fontFamily: pixel, fontSize: 56, fontWeight: 400, color: "#FFFFFA", backgroundColor: ARCADE_RUBRIKS[s.rubrik].tile, backgroundEnabled: false, backgroundRadius: 0, letterSpacing: 0, textAlign: "right" as const },
    backgroundColor: "#0C0D0D",
  };
}
