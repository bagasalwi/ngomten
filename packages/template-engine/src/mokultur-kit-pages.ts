import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { ARCHIVO_FONT_FACES } from "./fonts/archivo-fonts";
import { imageSlotAddRow, imageSlotHead, imageSlotPlaceholder, slideSlotAddButton, slideSlotAttrs, type SlideSlots } from "./image-slots";
import { RUBRIK_NAME_MAX, designOverrideCss, elementOffset } from "./design-overrides";
import { editorialFontCss } from "./editorial-style";
import { CLEAN_PHOTO_KEYS, CLEAN_PHOTO_LIMIT, EVENT_STATS_MAX, cleanPhotoGrid, parseRundownLine, photoArrangeOf, photoSplitOf } from "./clean-templates";
import { PHOTO_SPLIT_SCRIPT, photoSplitCss, photoSplitHandle } from "./photo-split";
import type { ExtraPageType } from "./extra-page-types";
import type { WorkspaceBrand } from "./brand";
import { MOKULTUR_RUBRIKS, resolveMokulturKitStyle, type MokulturKitLayout } from "./mokultur-kit-templates";
import { MOKULTUR_KIT_THEMES, mokulturKitLogoHtml, mokulturKitSourceLine } from "./mokultur-kit";

/**
 * The extra pages (extra-page-types.ts: Gambar saja, Teks + gambar, Rekap foto, Produk and the
 * event pages) in the Mokultur brand kit's look (mokultur-kit.ts): 3:4 (1080 × 1440), Archivo, the
 * logo slot at x 80, y 80 (96 high), one tag top right (the page's label in the rubrik colour, else
 * the "2/5" position like the isi pages), pictures as kartu (3 px line, 20 px corners, a hard 8 px
 * shadow), a **word** in a kuning block, the "Geser" pill on every page but the last.
 *
 * Theme (kertas / tinta), rubrik, logo, emphasis, page colour and every text's type follow the page
 * style like the kit's own pages (design-overrides.ts). Pictures share their area by the split line
 * (photo-split.ts), as on the clean and Ngobrolin pages.
 */
export interface MokulturKitPageInput {
  slideType: ExtraPageType;
  headline?: string;
  summary?: string;
  badge?: string;
  source?: string;
  /** Pictures in slot order (image, secondaryImage, tertiaryImage, quaternaryImage). */
  photos: Array<{ url?: string; x?: number; y?: number; zoom?: number }>;
  photoSplit?: number;
  photoArrange?: string;
  productInfo?: string;
  event?: { date?: string; place?: string; label?: string; handle?: string; stats?: Array<{ value?: string; label?: string }> };
  slideNumber?: number;
  slideCount?: number;
  style?: Record<string, any>;
  imageSlots?: boolean;
  slideId?: string;
  logoUrl?: string;
  logoAltUrl?: string;
  brand?: WorkspaceBrand;
  fontOrigin?: string;
}

/** Title size (export px) and weight of each page; Gambar saja has no title. */
export const MOKULTUR_KIT_PAGE_TITLE: Record<ExtraPageType, { px: number; weight: 700 | 800 | 900 }> = {
  photos: { px: 56, weight: 800 }, textPhotos: { px: 56, weight: 800 }, eventRecap: { px: 80, weight: 900 }, product: { px: 64, weight: 800 },
  eventCover: { px: 96, weight: 900 }, eventMoment: { px: 52, weight: 700 }, eventStats: { px: 80, weight: 900 }, eventSpotlight: { px: 64, weight: 800 }, eventRundown: { px: 80, weight: 900 },
};
/** The second text's size and weight per page (description, date and venue, activities, note). */
const SUMMARY: Partial<Record<ExtraPageType, { px: number; weight: number }>> = {
  product: { px: 32, weight: 500 }, eventCover: { px: 34, weight: 700 }, eventStats: { px: 32, weight: 500 }, eventSpotlight: { px: 32, weight: 500 }, eventRundown: { px: 36, weight: 600 },
};

const u = (px: number) => `${+(px / 10.8).toFixed(4)}cqw`;
/** Text and picture sizes shrink together (--k) when a long text would overflow its box. */
const t = (px: number) => `calc(var(--k, 1) * ${+(px / 10.8).toFixed(4)}cqw)`;
const crop = (value?: number) => (Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50);
const zoomOf = (value: unknown) => { const n = Number(value); return Number.isFinite(n) && n > 1.001 ? Math.min(2.5, n) : 0; };
const ARROW = `<svg viewBox="0 0 30 30" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15h21M17 7l8 8-8 8"/></svg>`;

/** What the editor's controls change here (and the text parts, through designOverrideCss). */
const SELECTORS = {
  headline: ".hl", summary: ".sm", source: ".src", category: ".tag:not(.tag--posisi)",
  logo: ".logo", text: ".fitbox", media: ".pgrid,.bleed",
} as const;

export function renderMokulturKitPageHtml(input: MokulturKitPageInput, layoutFallback: MokulturKitLayout = "berita"): string {
  const style = input.style || {};
  const s = resolveMokulturKitStyle(style, layoutFallback);
  const theme = MOKULTUR_KIT_THEMES[s.theme];
  const type = input.slideType;
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const headline = formatEditorialText(input.headline ?? "");
  const hasTitle = Boolean((input.headline || "").trim());
  const summary = (input.summary || "").trim();
  const badge = (input.badge || "").trim();
  const source = (input.source || "").trim();
  const ev = input.event || {};
  const rubrik = MOKULTUR_RUBRIKS[s.rubrik];
  const rubrikName = typeof style.mkRubrikName === "string" ? style.mkRubrikName.trim().slice(0, RUBRIK_NAME_MAX) : "";
  const tagShown = style.categoryVisible !== false;
  const last = Boolean(input.slideCount && (input.slideNumber || 1) >= input.slideCount);
  const geser = last ? "" : `<span class="geser">Geser ${ARROW}</span>`;
  const bottom = last ? 80 : 160;
  let splitScript = "";

  /** Top right: the page's label in the rubrik colour, else its position in the carousel, else the rubrik. */
  const corner = (dot = false) => {
    const tag = (text: string, live = false) => `<span class="tag category${s.rubrik === "kolab" ? " tag--kolab" : ""}" style="background:${rubrik.color}">${live ? `<i class="dot" aria-hidden="true"></i>` : ""}${esc(text)}</span>`;
    const position = input.slideCount && input.slideCount > 1 ? `${input.slideNumber || 1}/${input.slideCount}` : "";
    const html = badge && tagShown ? tag(badge, dot) : position ? `<span class="tag tag--posisi">${esc(position)}</span>` : tagShown ? tag(rubrikName || rubrik.tag) : "";
    return html ? `<div class="tag-slot">${html}</div>` : "";
  };

  /** One picture: its slot, focus point and zoom; an empty one shows its name (or the editor's slot). */
  const pic = (index: number, cls = "", css = "", label = `Foto ${index + 1}`) => {
    const photo = input.photos[index] || {};
    const attrs = slideSlotAttrs(slots, CLEAN_PHOTO_KEYS[index], label, !photo.url, index > 0 ? { optional: true } : {}) + (css ? ` style="${css}"` : "");
    const classes = ["pic", cls].filter(Boolean).join(" ");
    if (!photo.url) return `<div class="${classes} empty"${attrs}>${slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : `<span class="empty-label">${esc(label)}</span>`}</div>`;
    const zoom = zoomOf(photo.zoom);
    return `<div class="${classes}"${attrs}><img src="${esc(photo.url)}" alt="" style="object-position:${crop(photo.x)}% ${crop(photo.y)}%${zoom ? `;transform:scale(${zoom});transform-origin:${crop(photo.x)}% ${crop(photo.y)}%` : ""}"></div>`;
  };

  /** The pictures of a picture page sharing their area (the split line and "+ Foto n" in the editor). */
  const grid = (page: "photos" | "textPhotos" | "eventRecap") => {
    const all = input.photos.slice(0, CLEAN_PHOTO_LIMIT[page]).map((photo, index) => ({ ...photo, index }));
    while (all.length < CLEAN_PHOTO_LIMIT[page]) all.push({ index: all.length });
    const filled = all.filter((photo) => photo.url);
    const shown = filled.length ? filled : all.slice(0, 1);
    const g = cleanPhotoGrid(shown.length, photoArrangeOf(input.photoArrange, shown.length, page), photoSplitOf(input.photoSplit));
    const next = filled.length && filled.length < all.length ? all.find((photo) => !photo.url) : undefined;
    const add = next ? imageSlotAddRow(slideSlotAddButton(slots, CLEAN_PHOTO_KEYS[next.index], `Foto ${next.index + 1}`), "position:absolute;right:3%;bottom:3%;z-index:3") : "";
    const handle = slots.on && g.axis ? photoSplitHandle(g.axis, photoSplitOf(input.photoSplit)) : "";
    if (handle) splitScript = PHOTO_SPLIT_SCRIPT;
    const data = handle ? ` data-slide="${esc(slots.slideId || "")}" data-split-axis="${g.axis}" data-split-tracks="${g.tracks}"` : "";
    const cells = shown.map((photo, i) => pic(photo.index, i > 0 ? "" : g.wide ? "pic--wide" : g.tall ? "pic--tall" : "")).join("");
    return `<div class="pgrid" style="grid-template-columns:${g.columns};grid-template-rows:${g.rows}"${data}>${cells}${handle}${add}</div>`;
  };

  const titlePx = MOKULTUR_KIT_PAGE_TITLE[type].px;
  const title = (cls: string) => (hasTitle ? `<h1 class="${cls} hl" style="font-size:${t(titlePx)}">${headline}</h1>` : "");
  const sourceLine = source ? `<p class="sumber src source">${esc(mokulturKitSourceLine(source))}</p>` : "";
  /** A text box under the logo; its column grows to the bottom so the pictures take what the texts leave. */
  const stack = (inner: string) => `<div class="fitbox" style="left:${u(80)};right:${u(80)};top:${u(240)};bottom:${u(bottom)}"><div class="fit-inner pcol">${inner}</div></div>`;

  let body = "";
  if (type === "photos") {
    // Gambar saja: one or two kartu filling the page under the logo; the credit under them.
    body = stack(`${grid("photos")}${sourceLine}`);
  } else if (type === "textPhotos") {
    // Teks + gambar: an item title, then one to four kartu.
    body = stack(`${title("subjudul")}${grid("textPhotos")}${sourceLine}`);
  } else if (type === "eventRecap") {
    // Rekap foto: a big title over the mosaic (or the mosaic alone).
    body = stack(`${title("judul")}${grid("eventRecap")}${sourceLine}`);
  } else if (type === "product") {
    // Produk: the photo kartu, the name, a short description and the price as a kuning button.
    const info = (input.productInfo || "").trim();
    body = stack(`<div class="pgrid pgrid--one">${pic(0, "", "", "Foto produk")}</div>
      <div class="pbody">${title("subjudul")}${summary ? `<p class="isi sm summary">${esc(summary)}</p>` : ""}${info ? `<p class="harga-row"><span class="harga">${esc(info)}</span></p>` : ""}${sourceLine}</div>`);
  } else if (type === "eventCover") {
    // Sampul event: like Berita, the photo full bleed under a tinta fade, the label with a live dot,
    // the event's name, then its date and venue.
    const info = ([["Tanggal", ev.date], ["Lokasi", ev.place]] as const).filter(([, value]) => (value || "").trim())
      .map(([label, value]) => `<div><span class="elabel">${label}</span><span class="evalue sm summary">${esc((value || "").trim())}</span></div>`).join("");
    const coverBottom = source || !last ? 160 : 80;
    body = `${pic(0, "bleed", "position:absolute;inset:0", "Foto event")}<div class="gelap" style="height:${u(900)}"></div>
      <div class="fitbox" style="left:${u(80)};right:${u(80)};top:${u(260)};bottom:${u(coverBottom)};justify-content:flex-end;color:#FFFFFA"><div class="fit-inner">${title("judul")}${info ? `<div class="einfo">${info}</div>` : ""}</div></div>
      ${source ? `<p class="sumber src source" style="position:absolute;left:${u(80)};right:${u(last ? 80 : 420)};bottom:${u(76)};color:#CFCDBF">${esc(mokulturKitSourceLine(source))}</p>` : ""}`;
  } else if (type === "eventMoment") {
    // Momen: the photo kartu with its time label tilted over the lower edge, the story under it.
    const label = (ev.label || "").trim();
    body = `<div class="pgrid pgrid--one" style="position:absolute;left:${u(80)};top:${u(240)};width:${u(920)};height:${u(700)}">${pic(0, "", "", "Foto momen")}</div>
      ${label && tagShown ? `<span class="tag category momen${s.rubrik === "kolab" ? " tag--kolab" : ""}" style="background:${rubrik.color}">${esc(label)}</span>` : ""}
      <div class="fitbox" style="left:${u(80)};right:${u(80)};top:${u(1010)};bottom:${u(bottom)}"><div class="fit-inner">${title("cerita")}${sourceLine}</div></div>`;
  } else if (type === "eventStats") {
    // Angka event: up to four numbers on kartu, the first one kuning (one loud thing).
    const stats = (ev.stats || []).map((stat) => ({ value: String(stat?.value || "").trim(), label: String(stat?.label || "").trim() })).filter((stat) => stat.value || stat.label).slice(0, EVENT_STATS_MAX);
    const cells = stats.map((stat) => `<div class="estat"><strong class="enum">${esc(stat.value)}</strong>${stat.label ? `<span class="estat-label">${esc(stat.label)}</span>` : ""}</div>`).join("");
    body = stack(`${title("judul")}${cells ? `<div class="estats estats--${stats.length}">${cells}</div>` : ""}${summary ? `<p class="isi sm summary">${esc(summary)}</p>` : ""}${sourceLine}`);
  } else if (type === "eventSpotlight") {
    // Sorotan: the portrait kartu beside the name, a short description and the account as a tinta pill.
    const handle = (ev.handle || "").trim();
    body = stack(`<div class="espot"><div class="pgrid pgrid--one">${pic(0, "", "", "Foto")}</div><div class="espot-text">${title("subjudul")}${summary ? `<p class="isi sm summary">${esc(summary)}</p>` : ""}${handle ? `<p class="akun-row"><span class="akun">${esc(handle)}</span></p>` : ""}</div></div>${sourceLine}`);
  } else {
    // Rundown: the title, then one row per activity, its time in a kuning pill.
    const rows = summary.split(/\n+/).map((line) => line.trim()).filter(Boolean).slice(0, 10).map(parseRundownLine);
    body = stack(`${title("judul")}${rows.length ? `<ol class="erun">${rows.map((row) => `<li><span class="etime">${row.time ? `<b>${esc(row.time)}</b>` : ""}</span><span class="eact sm summary">${esc(row.activity)}</span></li>`).join("")}</ol>` : ""}${sourceLine}`);
  }

  // Ulasan's default white logo is for its poster cover: on the page colour these pages take the main one.
  const logoStyle = s.logo === "putih" && style.mkLogo !== "putih" && type !== "eventCover" ? { ...s, logo: "utama" as const } : s;
  const logo = mokulturKitLogoHtml(logoStyle, { layout: s.layout, style, logoUrl: input.logoUrl, logoAltUrl: input.logoAltUrl, brand: input.brand }, type === "eventCover", false);
  const main = `<main class="mk mk-page mk-${type}" data-design="mokultur-kit" style="aspect-ratio:1080/1440">${body}${logo}${corner(type === "eventCover")}${geser}</main>`;
  return documentHtml(s.emphasis, s.autoFit, theme, main, slots, style, input.fontOrigin, type, splitScript);
}

function documentHtml(emphasisMode: string, autoFit: boolean, theme: (typeof MOKULTUR_KIT_THEMES)[keyof typeof MOKULTUR_KIT_THEMES], main: string, slots: SlideSlots, style: Record<string, any>, fontOrigin = "", type: ExtraPageType, splitScript: string): string {
  const overrides = designOverrideCss(style, SELECTORS, { emphasisBlock: emphasisMode === "sorot" });
  const background = typeof style.backgroundColor === "string" && /^#[0-9a-f]{6}$/i.test(style.backgroundColor) ? style.backgroundColor : "";
  const logoScale = Number.isFinite(Number(style.logoScale)) ? Math.max(0.4, Math.min(1.8, Number(style.logoScale))) : 1;
  const logoPosition = ["center", "right"].includes(style.logoPosition) ? style.logoPosition : "left";
  const summary = SUMMARY[type];
  // The page's own choices, only where they differ from the kit.
  const custom = [
    background ? `main{background:${background}}` : "",
    logoScale !== 1 ? `.logo{height:${u(96 * logoScale)}!important}` : "",
    logoPosition === "center" ? `.logo{left:50%!important;transform:translateX(-50%)}` : "",
    logoPosition === "right" ? `.logo{left:auto!important;right:${u(80)}}` : "",
    Number.isFinite(Number(style.mediaRadius)) && style.mediaRadius !== null && style.mediaRadius !== "" ? `.pgrid .pic{border-radius:${u(Math.max(0, Math.min(100, Number(style.mediaRadius))))}}` : "",
    style.mediaFit === "contain" ? `.pic img{object-fit:contain}` : "",
    // Without the kuning block a **word** takes its text's colour (kertas ink, white on the event photo),
    // unless the page picks an emphasis colour.
    style.headline?.emphasisBackgroundEnabled === false ? `.hl strong,.hl em{color:inherit}` : "",
    // Moving the tag, the credit or the pictures out of the text box must not clip them.
    (["category", "source", "media"] as const).some((part) => { const at = elementOffset(style, part); return at.x || at.y; }) ? `.fitbox{overflow:visible}` : "",
  ].filter(Boolean).join("\n");
  const emphasis = emphasisMode === "italic"
    ? `font-style:italic;font-weight:900;background:none;color:inherit`
    : `font-style:normal;font-weight:900;background:#EEFF33;color:#141414;padding:0 .14em;margin:0 -.04em;-webkit-box-decoration-break:clone;box-decoration-break:clone`;
  const line = theme.garis;
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${ARCHIVO_FONT_FACES}${overrides.editorialFonts ? editorialFontCss(fontOrigin) : ""}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:Archivo,'Arial Black',system-ui,sans-serif}
  main{position:relative;width:100%;overflow:hidden;background:${theme.surface};color:${theme.ink}}
  h1,h2,p,ol{margin:0}
  .logo{position:absolute;left:${u(80)};top:${u(80)};height:${u(96)};width:auto;z-index:3}
  .tag-slot{position:absolute;right:${u(80)};top:${u(80)};height:${u(96)};display:flex;align-items:center;z-index:3}
  .tag{display:inline-flex;align-items:center;gap:${u(10)};padding:${u(12)} ${u(24)};border:${u(3)} solid #141414;border-radius:999px;color:#141414;font-weight:800;font-size:${u(26)};line-height:1;letter-spacing:.12em;text-transform:uppercase;box-shadow:${u(6)} ${u(6)} 0 #141414;white-space:nowrap}
  .tag--kolab{color:#EEFF33;box-shadow:${u(6)} ${u(6)} 0 #EEFF33}
  .tag--posisi{background:#FFFFFA!important;letter-spacing:.04em}
  .tag .dot{display:block;width:${u(16)};height:${u(16)};border-radius:50%;background:#E5372C;border:${u(2)} solid #141414}
  .judul{font-weight:900;line-height:1;letter-spacing:-.03em;overflow-wrap:anywhere;text-wrap:balance}
  .subjudul{font-weight:800;line-height:1.1;letter-spacing:-.01em;overflow-wrap:anywhere;text-wrap:balance}
  .cerita{font-weight:700;line-height:1.2;letter-spacing:-.01em;overflow-wrap:anywhere}
  .hl strong,.hl em{${emphasis}}
  .isi{font-weight:${summary?.weight || 500};font-size:${t(summary?.px || 32)};line-height:1.4;white-space:pre-line;overflow-wrap:anywhere}
  .sumber{font-weight:500;font-size:${u(24)};line-height:1.35;color:${theme.muted};z-index:2}
  .fitbox{position:absolute;display:flex;flex-direction:column;overflow:hidden;z-index:2}
  .pcol{display:flex;flex-direction:column;min-height:100%;padding:0 ${u(10)} ${u(10)} 0}
  .pcol>.hl+*{margin-top:${t(40)}}
  .pcol>.sumber,.pbody>.sumber,.mk-eventMoment .sumber{margin-top:${t(24)}}
  .pic{position:relative;overflow:hidden;min-width:0;min-height:0;display:grid;place-items:center;background:linear-gradient(140deg,#8C8A7E 0%,#5E5D55 55%,#3A3A33 100%)}
  .pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .empty-label{color:rgba(255,255,250,.55);font-weight:800;font-size:${u(28)};letter-spacing:.12em;text-transform:uppercase}
  .pgrid{position:relative;display:grid;gap:${u(32)};flex:1 1 0;min-height:${t(360)};z-index:1}
  .pgrid--one{grid-template-rows:1fr}
  .pgrid .pic{background-color:${theme.raised};border:${u(3)} solid ${line};border-radius:${u(20)};box-shadow:${u(8)} ${u(8)} 0 ${theme.bayangan}}
  .pgrid .pic.empty{background-image:linear-gradient(140deg,#8C8A7E 0%,#5E5D55 55%,#3A3A33 100%)}
  .pgrid .pic--wide{grid-column:1 / -1}.pgrid .pic--tall{grid-row:span 2}
  .gelap{position:absolute;left:0;right:0;bottom:0;background:linear-gradient(180deg,rgba(20,20,20,0) 0%,rgba(20,20,20,.88) 70%,rgba(20,20,20,.95) 100%)}
  .geser{position:absolute;right:${u(80)};bottom:${u(72)};display:inline-flex;align-items:center;gap:${u(12)};padding:${u(14)} ${u(28)};background:${theme.pillBg};color:${theme.pillInk};border-radius:999px;font-weight:800;font-size:${u(28)};line-height:1;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap;z-index:3}
  .geser svg{width:${u(30)};height:${u(30)}}
  .pbody{display:flex;flex-direction:column;margin-top:${t(48)}}
  .pbody .isi{margin-top:${t(16)}}
  .harga-row{margin-top:${t(28)}}
  .harga,.akun{display:inline-block;padding:${u(16)} ${u(32)};border-radius:999px;font-weight:900;font-size:${t(34)};line-height:1.1;overflow-wrap:anywhere}
  .harga{background:#EEFF33;color:#141414;border:${u(4)} solid #141414;box-shadow:${u(8)} ${u(8)} 0 ${theme.bayangan}}
  .akun{background:${theme.pillBg};color:${theme.pillInk};font-weight:800;font-size:${t(30)}}
  .akun-row{margin-top:${t(24)}}
  .einfo{display:grid;grid-template-columns:1fr 1fr;gap:${u(32)};margin-top:${t(32)};padding-top:${t(24)};border-top:${u(3)} solid #FFFFFA}
  .einfo div{display:flex;flex-direction:column;gap:${t(8)};min-width:0}
  .elabel{font-weight:800;font-size:${u(22)};line-height:1.2;letter-spacing:.12em;text-transform:uppercase;color:#EEFF33}
  .evalue{font-weight:${summary?.weight || 700};font-size:${t(summary?.px || 34)};line-height:1.25;color:#FFFFFA;overflow-wrap:anywhere}
  .momen{position:absolute;left:${u(110)};top:${u(904)};z-index:3;max-width:${u(860)};overflow:hidden;text-overflow:ellipsis;transform:rotate(-3deg)}
  .estats{flex:1 1 auto;display:grid;align-content:center;gap:${t(36)} ${u(36)}}
  .estats--2,.estats--4{grid-template-columns:1fr 1fr}
  .estat{display:flex;flex-direction:column;gap:${t(12)};min-width:0;padding:${t(32)} ${u(36)};background:${theme.raised};color:${theme.ink};border:${u(3)} solid ${line};border-radius:${u(20)};box-shadow:${u(8)} ${u(8)} 0 ${theme.bayangan}}
  .estat:first-child{background:#EEFF33;color:#141414;border-color:#141414}
  .enum{font-weight:900;font-size:${t(120)};line-height:.95;letter-spacing:-.04em;overflow-wrap:break-word}
  .estats--1 .enum{font-size:${t(200)}}.estats--2 .enum,.estats--4 .enum{font-size:${t(100)}}
  .estat-label{font-weight:700;font-size:${t(30)};line-height:1.25;overflow-wrap:anywhere}
  .estats+.isi{margin-top:${t(32)}}
  .espot{display:grid;grid-template-columns:52fr 48fr;gap:${u(48)};flex:1 1 0;min-height:${t(560)}}
  .espot .pgrid{min-height:0}
  .espot-text{display:flex;flex-direction:column;justify-content:flex-end;min-width:0}
  .espot-text .isi{margin-top:${t(20)}}
  .erun{list-style:none;padding:0;display:flex;flex-direction:column;border-top:${u(4)} solid ${line}}
  .erun li{display:grid;grid-template-columns:${t(240)} 1fr;gap:${u(24)};align-items:center;padding:${t(22)} 0;border-bottom:${u(3)} solid ${line}26}
  .etime b{display:inline-block;padding:${u(8)} ${u(20)};background:#EEFF33;color:#141414;border:${u(3)} solid #141414;border-radius:999px;font-weight:800;font-size:${t(30)};font-variant-numeric:tabular-nums;white-space:nowrap}
  .eact{font-weight:${summary?.weight || 600};font-size:${t(summary?.px || 36)};line-height:1.25;overflow-wrap:anywhere}
  ${splitScript ? photoSplitCss() : ""}
  ${custom}
  ${overrides.css}
  </style>${imageSlotHead(slots.on)}</head><body>${main}${splitScript}
  <script>(async()=>{try{await document.fonts.ready;if(${autoFit}){const boxes=[...document.querySelectorAll('.fitbox')];const over=()=>boxes.some(b=>{const i=b.firstElementChild;return i&&i.offsetHeight>b.clientHeight+1});let k=1;document.documentElement.style.removeProperty('--k');while(over()&&k>0.45){k=Math.round((k-0.03)*100)/100;document.documentElement.style.setProperty('--k',k);}}}finally{document.body.dataset.layoutReady='true';}})();</script></body></html>`;
}

// --- Editor defaults -----------------------------------------------------------------------------
/**
 * The type and colours an extra page draws with, as editorial text styles (the editor shows these
 * until a person changes one; only what the page style sets is applied). Sizes are export px.
 */
export function mokulturKitPageTextDefaults(style: Record<string, any> | undefined, layoutFallback: MokulturKitLayout, slideType: ExtraPageType) {
  const s = resolveMokulturKitStyle(style, layoutFallback);
  const theme = MOKULTUR_KIT_THEMES[s.theme];
  const onPhoto = slideType === "eventCover";
  const { px, weight } = MOKULTUR_KIT_PAGE_TITLE[slideType];
  const second = SUMMARY[slideType] || { px: 32, weight: 500 };
  const font = "archivo" as const;
  const rubrik = MOKULTUR_RUBRIKS[s.rubrik];
  return {
    headline: {
      fontFamily: font, fontSize: px, fontWeight: weight, color: onPhoto ? "#FFFFFA" : theme.ink,
      lineHeight: weight === 900 ? 1 : weight === 800 ? 1.1 : 1.2, letterSpacing: +(px * (weight === 900 ? -0.03 : -0.01)).toFixed(1),
      textAlign: "left" as const, emphasisBackgroundColor: "#EEFF33", emphasisWeight: 900, autoFit: true,
    },
    summary: { fontFamily: font, fontSize: second.px, fontWeight: second.weight, color: onPhoto ? "#FFFFFA" : theme.ink, lineHeight: slideType === "eventCover" || slideType === "eventRundown" ? 1.25 : 1.4, letterSpacing: 0, textAlign: "left" as const },
    source: { fontFamily: font, fontSize: 24, fontWeight: 500, color: onPhoto ? "#CFCDBF" : theme.muted, letterSpacing: 0, textAlign: "left" as const },
    category: { fontFamily: font, fontSize: 26, fontWeight: 800, color: s.rubrik === "kolab" ? "#EEFF33" : "#141414", backgroundColor: rubrik.color, backgroundEnabled: true, backgroundRadius: 100, letterSpacing: 3.1, textAlign: "left" as const },
    backgroundColor: theme.surface,
  };
}
