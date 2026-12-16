import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { BINCANG_FONT_FACES } from "./fonts/bincang-fonts";
import { INTER_FONT_FACE } from "./fonts/inter";
import { imageSlotAddRow, imageSlotHead, imageSlotPlaceholder, slideSlotAddButton, slideSlotAttrs, type SlideSlots } from "./image-slots";
import { BINCANG_PAGE_TITLE_PX, BINCANG_PALETTES, bincangMark, bincangTitlePx, resolveBincangStyle, titleFontCss, type BincangLabel, type BincangPalette } from "./bincang-templates";
import { BUBBLE_CLIP, BUBBLE_PATH, EMPTY_FILL, EMPTY_HINT, SOFT_ON_DARK, SOURCE_ON_LIGHT, labelColors } from "./bincang-foto";
import { CLEAN_PHOTO_KEYS, CLEAN_PHOTO_LIMIT, EVENT_STATS_MAX, cleanPhotoGrid, parseRundownLine, photoArrangeOf, photoSplitOf } from "./clean-templates";
import { PHOTO_SPLIT_SCRIPT, photoSplitCss, photoSplitHandle } from "./photo-split";
import type { ExtraPageType } from "./extra-page-types";

/**
 * The extra pages (extra-page-types.ts: picture pages, Produk, event pages) in Bincang's
 * look, after its Figma photo frames (bincang-foto.ts): 3:4 (1080 × 1440), the Logo Slot at
 * x 80, y 80 (Warna Terang on photos, red and charcoal; Gelap on cream), the Label Kategori or the
 * "2/5" number at the top right, Bricolage Grotesque titles with one **word** in EB Garamond
 * Italic, Inter for labels and body, photos full bleed with 8 px charcoal seams (rounded 24 px when
 * they sit inside cream margins) and the speech-bubble frame for a guest.
 *
 * Palette, logo, label colour, title face and title size come from the page style like the other
 * Bincang pages. The pictures share their area by the split line (photo-split.ts), as on the
 * clean pages.
 */
export interface BincangPageInput {
  /** The workspace name (bincangMark). */
  brandName?: string;
  /** The workspace tagline; Bincang pages draw no label of their own (accepted for one call shape). */
  brandTagline?: string;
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
}

const u = (px: number) => `${+(px / 10.8).toFixed(4)}cqw`;
/** Text sizes shrink together (--k) when a block needs more room than it has. */
const t = (px: number) => `calc(var(--k, 1) * ${+(px / 10.8).toFixed(4)}cqw)`;
const crop = (value?: number) => (Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50);
const zoomOf = (value: unknown) => { const n = Number(value); return Number.isFinite(n) && n > 1.001 ? Math.min(2.5, n) : 0; };

type Ground = "photo" | "dark" | "light";

/** Logo Slot: Warna Terang on photos, red and charcoal; Gelap on cream (brand rule). */
function logo(p: BincangPalette, variant: "ikon" | "teks", ground: Ground, brandName = ""): string {
  const m = bincangMark(brandName);
  if (!m.label) return `<div class="slot slot-left logo"></div>`;
  const light = ground === "light";
  const mark = variant === "teks"
    ? `<span class="wordmark" style="color:${light ? p.arang : p.krem}">${m.lead ? `${esc(m.lead)} ` : ""}<em style="color:${light ? p.utama : p.sorot}">${esc(m.last)}.</em></span>`
    : `<svg class="bubble" viewBox="0 0 74.88 72" role="img" aria-label="${esc(m.label)}"><path d="${BUBBLE_PATH}" fill="${light ? p.utama : p.krem}"></path><text x="37.44" y="40.3" text-anchor="middle" font-family="EB Garamond, serif" font-style="italic" font-weight="600" font-size="44.7" fill="${light ? p.krem : p.utama}">${esc(m.initials)}</text></svg>`;
  return `<div class="slot slot-left logo">${mark}</div>`;
}

export function renderBincangPageHtml(input: BincangPageInput): string {
  const s = resolveBincangStyle(input.style);
  const p = BINCANG_PALETTES[s.palette];
  const type = input.slideType;
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };
  const titlePx = bincangTitlePx(input.style, BINCANG_PAGE_TITLE_PX[type] || 72);
  const hasTitle = Boolean((input.headline || "").trim());
  const headline = formatEditorialText(input.headline ?? "");
  const summary = (input.summary || "").trim();
  const badge = (input.badge || "").trim();
  const source = (input.source || "").trim();
  const ev = input.event || {};
  const onRed = p.onUtama;
  const softOnRed = p.onUtama === p.krem ? p.sorot : p.onUtama;
  let splitScript = "";

  /** The Label Kategori (its colour per page unless the page picks one), else the carousel number. */
  const corner = (auto: Exclude<BincangLabel, "auto">, ground: Ground, dot = false) => {
    if (badge) {
      const [bg, fg] = labelColors(p, s.label === "auto" ? auto : s.label);
      return `<div class="slot slot-right"><span class="label badge" style="background:${bg};color:${fg}">${dot ? `<i class="dot" style="background:${bg === p.utama ? p.krem : p.utama}"></i>` : ""}${esc(badge)}</span></div>`;
    }
    return input.slideCount && input.slideCount > 1
      ? `<div class="slot slot-right"><span class="num" style="color:${ground === "light" ? p.arang : p.krem}">${input.slideNumber || 1}/${input.slideCount}</span></div>`
      : "";
  };

  /** One picture: its slot, focus point and zoom; an empty one shows Figma's hint (or the editor's slot). */
  const pic = (index: number, cls = "", style = "", label = `Foto ${index + 1}`) => {
    const photo = input.photos[index] || {};
    const key = CLEAN_PHOTO_KEYS[index];
    const attrs = slideSlotAttrs(slots, key, label, !photo.url, index > 0 ? { optional: true } : {}) + (style ? ` style="${style}"` : "");
    if (!photo.url) return `<div class="pic empty ${cls}"${attrs}>${slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : `<span class="hint">Tempel foto di sini</span>`}</div>`;
    const zoom = zoomOf(photo.zoom);
    return `<div class="pic ${cls}"${attrs}><img src="${esc(photo.url)}" alt="" style="object-position:${crop(photo.x)}% ${crop(photo.y)}%${zoom ? `;transform:scale(${zoom});transform-origin:${crop(photo.x)}% ${crop(photo.y)}%` : ""}"></div>`;
  };

  /** The pictures of a picture page sharing their area (the split line and "+ Foto n" in the editor). */
  const grid = (page: "photos" | "textPhotos" | "eventRecap", cls: string, style = "") => {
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
    return `<div class="pgrid ${cls}" style="grid-template-columns:${g.columns};grid-template-rows:${g.rows}${style ? `;${style}` : ""}"${data}>${cells}${handle}${add}</div>`;
  };

  const title = (color: string, cls = "hs") => (hasTitle ? `<h1 class="${cls}" style="font-size:${t(titlePx)};color:${color}">${headline}</h1>` : "");
  const sourceLine = (color: string) => (source ? `<p class="src" style="color:${color}">${esc(source)}</p>` : "");
  const creditPill = source ? `<span class="credit" style="background:${p.krem};color:${p.arang}">${esc(source)}</span>` : "";

  let background = p.krem;
  let accent = p.utama;
  let ground: Ground = "photo";
  let body = "";

  if (type === "photos") {
    // Gambar saja: one or two photos full bleed, an 8 px charcoal seam, the credit as a cream pill.
    background = p.arang;
    body = `${grid("photos", "pgrid--bleed", "position:absolute;inset:0")}${creditPill}${corner("jambu", "photo")}`;
  } else if (type === "eventRecap") {
    // Rekap foto: photos of the event afterwards, a mosaic full bleed under the label and title on charcoal.
    background = p.arang;
    accent = p.accentOnArang;
    if (hasTitle) {
      body = `<div class="stack fit" style="inset:0;padding-top:${u(200)}">
        <div class="head">${title(p.krem)}${sourceLine(SOFT_ON_DARK)}</div>
        ${grid("eventRecap", "pgrid--bleed", "flex:1 1 0;min-height:" + t(560))}
      </div>${corner("jambu", "dark")}`;
      ground = "dark";
    } else {
      body = `${grid("eventRecap", "pgrid--bleed", "position:absolute;inset:0")}${creditPill}${corner("jambu", "photo")}`;
    }
  } else if (type === "textPhotos") {
    // Teks + gambar: the title on cream, then one to four rounded photos in the margins.
    ground = "light";
    body = `<div class="stack fit" style="left:${u(80)};right:${u(80)};top:${u(200)};bottom:${u(80)}">
      ${title(p.arang)}
      ${grid("textPhotos", "pgrid--round", `flex:1 1 0;min-height:${t(420)}${hasTitle ? `;margin-top:${t(40)}` : ""}`)}
      ${source ? `<p class="src" style="color:${SOURCE_ON_LIGHT};margin-top:${t(20)}">${esc(source)}</p>` : ""}
    </div>${corner("merah", "light")}`;
  } else if (type === "product") {
    // Produk: the photo full bleed above, the name, a short description and the price as a red button on cream.
    const info = (input.productInfo || "").trim();
    body = `<div class="stack fit" style="inset:0">
      <div class="pgrid pgrid--bleed" style="flex:1 1 0;min-height:${t(560)}">${pic(0, "", "", "Foto produk")}</div>
      <div class="text" style="padding:${u(48)} ${u(80)} ${u(80)};gap:${u(18)}">
        ${title(p.arang)}
        ${summary ? `<p class="isi" style="color:${p.muted}">${esc(summary)}</p>` : ""}
        ${info ? `<span class="button" style="background:${p.utama};color:${p.onUtama}">${esc(info)}</span>` : ""}
        ${sourceLine(SOURCE_ON_LIGHT)}
      </div>
    </div>${corner("kunyit", "photo")}`;
  } else if (type === "eventCover") {
    // Sampul event: the photo full bleed, the label with a live dot, a red panel with the name, date and venue.
    accent = p.accentOnUtama;
    const info = ([["Tanggal", ev.date], ["Lokasi", ev.place]] as const).filter(([, value]) => (value || "").trim())
      .map(([label, value]) => `<div><span class="elabel" style="color:${softOnRed}">${label}</span><span class="evalue summary">${esc((value || "").trim())}</span></div>`).join("");
    body = `${pic(0, "", "position:absolute;inset:0", "Foto event")}
      <div class="panel fit" style="left:${u(80)};bottom:${u(80)};width:${u(920)};max-height:${u(1128)};padding:${u(48)};gap:${u(28)};background:${p.utama};color:${onRed}">
        ${title(onRed)}
        ${info ? `<div class="einfo" style="border-color:${onRed}55">${info}</div>` : ""}
        ${sourceLine(softOnRed)}
      </div>${corner("kunyit", "photo", true)}`;
  } else if (type === "eventMoment") {
    // Momen: the photo above with its time chip, the story on cream.
    const label = (ev.label || "").trim();
    body = `${pic(0, "", `position:absolute;left:0;top:0;width:100%;height:${u(900)}`, "Foto momen")}
      ${label ? `<span class="label chip" style="left:${u(80)};top:${u(788)};background:${p.label};color:${p.labelText}">${esc(label)}</span>` : ""}
      <div class="stack fit" style="left:${u(80)};right:${u(80)};top:${u(960)};bottom:${u(80)};gap:${u(20)}">${title(p.arang)}${sourceLine(SOURCE_ON_LIGHT)}</div>
      ${corner("kunyit", "photo")}`;
  } else if (type === "eventStats") {
    // Angka event: the numbers in the accent on red, their labels in cream.
    background = p.utama;
    accent = p.accentOnUtama;
    ground = "dark";
    const stats = (ev.stats || []).map((stat) => ({ value: String(stat?.value || "").trim(), label: String(stat?.label || "").trim() })).filter((stat) => stat.value || stat.label).slice(0, EVENT_STATS_MAX);
    body = `<div class="stack fit" style="left:${u(80)};right:${u(80)};top:${u(200)};bottom:${u(80)}">
      ${title(onRed)}
      ${stats.length ? `<div class="estats estats--${stats.length}">${stats.map((stat) => `<div class="estat" style="border-color:${onRed}59"><strong class="enum" style="color:${p.accentOnUtama}">${esc(stat.value)}</strong>${stat.label ? `<span class="estat-label" style="color:${onRed}">${esc(stat.label)}</span>` : ""}</div>`).join("")}</div>` : ""}
      ${summary ? `<p class="isi" style="color:${softOnRed}">${esc(summary)}</p>` : ""}
      ${sourceLine(softOnRed)}
    </div>${corner("kunyit", "dark")}`;
  } else if (type === "eventSpotlight") {
    // Sorotan: the guest in the speech bubble on charcoal, the name in italic serif, the account as a red button.
    background = p.arang;
    accent = p.sorot;
    ground = "dark";
    const handle = (ev.handle || "").trim();
    body = `${pic(0, "pic-bubble", `position:absolute;left:${u(80)};top:${u(200)};width:${u(760)};height:${u(730.8)}`, "Foto")}
      <div class="stack fit" style="left:${u(80)};right:${u(80)};top:${u(966)};bottom:${u(80)};gap:${u(16)}">
        ${title(p.krem, "guest")}
        ${summary ? `<p class="isi" style="color:${SOFT_ON_DARK}">${esc(summary)}</p>` : ""}
        ${handle ? `<span class="button" style="background:${p.utama};color:${p.onUtama}">${esc(handle)}</span>` : ""}
        ${sourceLine(SOFT_ON_DARK)}
      </div>${corner("jambu", "dark")}`;
  } else {
    // Rundown: the title on cream, one row per activity, its time in a red pill.
    ground = "light";
    const rows = summary.split(/\n+/).map((line) => line.trim()).filter(Boolean).slice(0, 10).map(parseRundownLine);
    body = `<div class="stack fit" style="left:${u(80)};right:${u(80)};top:${u(200)};bottom:${u(80)}">
      ${title(p.arang)}
      ${rows.length ? `<ol class="erun" style="border-color:${p.arang}">${rows.map((row) => `<li style="border-color:${p.arang}26"><span class="etime">${row.time ? `<b style="background:${p.utama};color:${p.onUtama}">${esc(row.time)}</b>` : ""}</span><span class="eact summary" style="color:${p.arang}">${esc(row.activity)}</span></li>`).join("")}</ol>` : ""}
      ${sourceLine(SOURCE_ON_LIGHT)}
    </div>${corner("merah", "light")}`;
  }

  // The logo sits on what is under the top-left corner: a photo, red or charcoal, or cream.
  const logoGround: Ground = type === "textPhotos" || type === "eventRundown" ? "light" : ground === "dark" ? "dark" : "photo";
  const bubble = type === "eventSpotlight";
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${BINCANG_FONT_FACES}${INTER_FONT_FACE}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:Inter,Arial,sans-serif}
  main{position:relative;width:100%;aspect-ratio:1080/1440;overflow:hidden}
  h1,p,ol{margin:0}
  .slot{position:absolute;top:${u(80)};height:${u(72)};display:flex;align-items:center;z-index:4}
  .slot-left{left:${u(80)}}.slot-right{right:${u(80)}}
  .bubble{height:${u(72)};width:auto;display:block}
  .wordmark{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;font-size:${u(44)};letter-spacing:-.05em;line-height:1;white-space:nowrap}
  .wordmark em{font-family:'EB Garamond',serif;font-style:italic;font-weight:500;font-size:1.159em}
  .label{display:inline-flex;align-items:center;gap:${u(12)};height:${u(72)};padding:0 ${u(30)};border-radius:${u(36)};font-weight:700;font-size:${u(30)};letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
  .label .dot{display:block;width:${u(16)};height:${u(16)};border-radius:50%}
  .chip{position:absolute;z-index:3;max-width:${u(920)};overflow:hidden;text-overflow:ellipsis}
  .num{font-weight:600;font-size:${u(32)}}
  .pic{position:relative;overflow:hidden;background:${EMPTY_FILL};min-width:0;min-height:0}
  .pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .pic.empty{display:grid;place-items:center}.hint{font-weight:500;font-size:${u(32)};color:${EMPTY_HINT}}
  .pic-bubble{clip-path:url(#nk-bubble)}
  .pgrid{position:relative;display:grid}
  .pgrid--bleed{gap:${u(8)};background:${p.arang}}
  .pgrid--round{gap:${u(16)}}.pgrid--round .pic{border-radius:${u(24)}}
  .pgrid .pic--wide{grid-column:1 / -1}.pgrid .pic--tall{grid-row:span 2}
  .stack{position:absolute;display:flex;flex-direction:column;overflow:hidden;z-index:1}
  .head{display:flex;flex-direction:column;gap:${u(16)};padding:0 ${u(80)} ${u(48)}}
  .text{display:flex;flex-direction:column;align-items:flex-start}
  .panel{position:absolute;display:flex;flex-direction:column;overflow:hidden;border-radius:${u(24)};z-index:2}
  .hs{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;line-height:.95;letter-spacing:-.04em;overflow-wrap:anywhere;text-wrap:pretty}
  .hs strong,.hs em{font-family:'EB Garamond',serif;font-style:italic;font-weight:500;font-size:1.155em;letter-spacing:0;color:${accent}}
  .guest{font-family:'EB Garamond',serif;font-style:italic;font-weight:500;line-height:1;overflow-wrap:anywhere}
  .guest strong,.guest em{font-weight:700;color:${accent}}
  .isi{font-size:${t(34)};line-height:1.4;white-space:pre-line;overflow-wrap:anywhere}
  .src{font-weight:500;font-size:${t(26)}}
  .credit{position:absolute;left:${u(80)};bottom:${u(80)};z-index:3;max-width:${u(920)};padding:${u(14)} ${u(26)};border-radius:${u(36)};font-weight:600;font-size:${u(26)};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .button{align-self:flex-start;padding:${u(22)} ${u(38)};border-radius:999px;font-weight:700;font-size:${t(34)};line-height:1.2;overflow-wrap:anywhere}
  .einfo{display:grid;grid-template-columns:1fr 1fr;gap:${u(32)};padding-top:${t(22)};border-top:${u(3)} solid}
  .einfo div{display:flex;flex-direction:column;gap:${t(6)};min-width:0}
  .elabel{font-weight:700;font-size:${u(22)};letter-spacing:.08em;text-transform:uppercase}
  .evalue{font-weight:700;font-size:${t(32)};line-height:1.25;overflow-wrap:anywhere}
  .estats{flex:1 1 auto;display:grid;align-content:center;gap:${t(40)} ${u(48)};margin:${t(32)} 0}
  .estats--2,.estats--4{grid-template-columns:1fr 1fr}
  .estat{display:flex;flex-direction:column;gap:${t(10)};padding-top:${t(20)};border-top:${u(3)} solid;min-width:0}
  .enum{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;font-size:${t(150)};line-height:.9;letter-spacing:-.05em;overflow-wrap:break-word}
  .estats--2 .enum,.estats--4 .enum{font-size:${t(112)}}.estats--1 .enum{font-size:${t(220)}}
  .estat-label{font-weight:600;font-size:${t(34)};line-height:1.25;overflow-wrap:anywhere}
  .erun{list-style:none;padding:0;margin-top:${t(44)};display:flex;flex-direction:column;border-top:${u(4)} solid}
  .erun li{display:grid;grid-template-columns:${t(250)} 1fr;gap:${u(24)};align-items:center;padding:${t(20)} 0;border-bottom:${u(2)} solid}
  .etime b{display:inline-block;padding:${u(8)} ${u(20)};border-radius:${u(36)};font-weight:700;font-size:${t(30)};font-variant-numeric:tabular-nums;white-space:nowrap}
  .eact{font-weight:600;font-size:${t(38)};line-height:1.25;overflow-wrap:anywhere}
  ${splitScript ? photoSplitCss() : ""}
  ${titleFontCss(s.titleFont, "Inter")}</style>${imageSlotHead(slots.on)}</head><body>${bubble ? `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><clipPath id="nk-bubble" clipPathUnits="objectBoundingBox"><path d="${BUBBLE_CLIP}"></path></clipPath></svg>` : ""}
  <main class="nk nk-page nk-${type}" data-design="bincang" style="background:${background}">
    ${body}
    ${logo(p, s.logo, logoGround, input.brandName)}
  </main>${splitScript}
  <script>(async()=>{try{await document.fonts.ready;if(${s.autoFit}){const boxes=[...document.querySelectorAll('.fit')];const need=b=>{const kids=[...b.children],cs=getComputedStyle(b);if(!kids.length)return 0;const last=kids[kids.length-1];return last.offsetTop+last.offsetHeight-kids[0].offsetTop+parseFloat(cs.paddingTop)+parseFloat(cs.paddingBottom);};const room=b=>{const max=parseFloat(getComputedStyle(b).maxHeight);return Number.isNaN(max)?b.clientHeight:max;};const over=()=>boxes.some(b=>need(b)>room(b)+1);let k=1;document.documentElement.style.removeProperty('--k');while(over()&&k>0.45){k=Math.round((k-0.03)*100)/100;document.documentElement.style.setProperty('--k',k);}}}finally{document.body.dataset.layoutReady='true';}})();</script></body></html>`;
}

