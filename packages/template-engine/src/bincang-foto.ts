import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { BINCANG_FONT_FACES } from "./fonts/bincang-fonts";
import { INTER_FONT_FACE } from "./fonts/inter";
import { imageSlotHead, imageSlotPlaceholder, slideSlotAttrs, type SlideSlots } from "./image-slots";
import {
  BINCANG_PALETTES, bincangItemPhoto, bincangMark, bincangTitlePx, resolveBincangStyle, titleFontCss,
  type BincangFotoLayout, type BincangLabel, type BincangPalette,
} from "./bincang-templates";

/**
 * Bincang's photo templates, from the Figma page "Template Foto Instagram" (file
 * Fi5Fsh20gmc0W4bEe02APG, page 14:2): five feed posts, the photo carousel (cover; items with the
 * photo above, full-bleed or two photos; the call) and three Reels covers. Positions are the
 * frames' own (px on the 1080-wide canvas): the Logo Slot at x 80, y 80 (Reels y 320, clear of the
 * app bar), the Label Kategori or the slide number beside it, text blocks under the photo or in a
 * panel anchored 80 px from the bottom (Reels: on the caption zone's top edge, y 1500).
 * Inter (labels, body) is embedded in these documents only.
 */
export interface BincangFotoInput {
  /** The workspace name (bincangMark). */
  brandName?: string;
  /** The workspace tagline (Brand → Identitas), the "KABAR …" label; default "KABAR TERKINI". */
  brandTagline?: string;
  layout: BincangFotoLayout;
  slideType?: string;
  headline?: string;
  summary?: string;
  badge?: string;
  source?: string;
  imageUrl?: string;
  cropX?: number;
  cropY?: number;
  secondaryImageUrl?: string;
  secondaryCropX?: number;
  secondaryCropY?: number;
  itemPhoto?: unknown;
  /** The page's own number in place of the automatic "01", and one more paragraph. */
  numberText?: string;
  extra?: string;
  slideNumber?: number;
  slideCount?: number;
  style?: Record<string, any>;
  imageSlots?: boolean;
  slideId?: string;
}

const u = (px: number) => `${+(px / 10.8).toFixed(4)}cqw`;
/**
 * Text sizes shrink together (--k) when a block's stacked lines need more room than it has (its
 * height, or max-height for a panel anchored at the bottom). Lines are 0.92 high, so glyphs hang
 * past their boxes: blocks don't clip, and scrollHeight would always report an overflow.
 */
const t = (px: number) => `calc(var(--k, 1) * ${+(px / 10.8).toFixed(4)}cqw)`;
const crop = (value?: number) => (Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50);
const box = (x: number, y: number, w: number, h: number) => `left:${u(x)};top:${u(y)};width:${u(w)};height:${u(h)}`;
const plain = (value?: string) => (value || "").replace(/\*+/g, "").trim();
const pad = (n: number) => String(Math.max(1, n)).padStart(2, "0");

/** Figma's empty photo fill and its "Tempel foto di sini" hint. */
export const EMPTY_FILL = "#5A4741";
export const EMPTY_HINT = "#C9B4AA";
/** Fixed neutrals of the frames: soft text on charcoal, the source line on cream. */
export const SOFT_ON_DARK = "#E9D4C8";
export const SOURCE_ON_LIGHT = "#5A3B35";

/** The speech bubble (Logo Slot "Gelembung", and every bubble photo frame: same proportions). */
export const BUBBLE_PATH = "M10.08 0H64.8C71.52 0 74.88 3.36 74.88 10.08V46.08C74.88 52.8 71.52 56.16 64.8 56.16H33.12L15.84 72L18.72 56.16H10.08C3.36 56.16 0 52.8 0 46.08V10.08C0 3.36 3.36 0 10.08 0Z";
/** The same path in object-bounding-box units (÷ 74.88, ÷ 72) for clipping photos. */
export const BUBBLE_CLIP = "M.1346 0H.8654C.9551 0 1 .0467 1 .14V.64C1 .7333 .9551 .78 .8654 .78H.4423L.2115 1L.25 .78H.1346C.0449 .78 0 .7333 0 .64V.14C0 .0467 .0449 0 .1346 0Z";

type Slots = SlideSlots;
type Photo = { url?: string; x?: number; y?: number; key: "image" | "secondaryImage"; label: string };

/** Logo Slot, Warna Terang (every foto layout puts it on a photo, red or charcoal). */
function logo(p: BincangPalette, variant: "ikon" | "teks", top: number, brandName = ""): string {
  const m = bincangMark(brandName);
  if (!m.label) return `<div class="slot slot-left logo" style="top:${u(top)}"></div>`;
  const mark = variant === "teks"
    ? `<span class="wordmark" style="color:${p.krem}">${m.lead ? `${esc(m.lead)} ` : ""}<em style="color:${p.sorot}">${esc(m.last)}.</em></span>`
    : `<svg class="bubble" viewBox="0 0 74.88 72" role="img" aria-label="${esc(m.label)}"><path d="${BUBBLE_PATH}" fill="${p.krem}"></path><text x="37.44" y="40.3" text-anchor="middle" font-family="EB Garamond, serif" font-style="italic" font-weight="600" font-size="44.7" fill="${p.utama}">${esc(m.initials)}</text></svg>`;
  return `<div class="slot slot-left logo" style="top:${u(top)}">${mark}</div>`;
}

export function labelColors(p: BincangPalette, color: Exclude<BincangLabel, "auto">): [string, string] {
  if (color === "kunyit") return [p.label, p.labelText];
  if (color === "jambu") return [p.sorot, p.arang];
  if (color === "krem") return [p.krem, p.utama];
  return [p.utama, p.onUtama];
}

function label(p: BincangPalette, text: string, auto: Exclude<BincangLabel, "auto">, chosen: BincangLabel, top: number): string {
  if (!text) return "";
  const [bg, fg] = labelColors(p, chosen === "auto" ? auto : chosen);
  return `<div class="slot slot-right" style="top:${u(top)}"><span class="label badge" style="background:${bg};color:${fg}">${esc(text)}</span></div>`;
}

function number(p: BincangPalette, input: BincangFotoInput): string {
  return input.slideCount ? `<div class="slot slot-right" style="top:${u(80)}"><span class="num" style="color:${p.krem}">${input.slideNumber || 1}/${input.slideCount}</span></div>` : "";
}

/** A photo area at Figma's position; `bubble` clips it to the speech bubble. */
function photo(slots: Slots, image: Photo, geometry: string, bubble = false): string {
  const cls = `ph${bubble ? " ph-bubble" : ""}`;
  const attrs = slideSlotAttrs(slots, image.key, image.label, !image.url);
  if (image.url) return `<div class="${cls}" style="${geometry}"${attrs}><img src="${esc(image.url)}" alt="" style="object-position:${crop(image.x)}% ${crop(image.y)}%"></div>`;
  return `<div class="${cls} empty" style="${geometry}"${attrs}>${slots.on ? imageSlotPlaceholder(true, "inset:0", "lg") : `<span class="hint">Tempel foto di sini</span>`}</div>`;
}

export function renderBincangFotoHtml(input: BincangFotoInput): string {
  const s = resolveBincangStyle(input.style);
  const p = BINCANG_PALETTES[s.palette];
  /** The title's size: the page's own (editor "Ukuran judul") or the frame's. */
  const title = (px: number) => bincangTitlePx(input.style, px);
  // Page options: a photo above the text grows or shrinks (the text follows it), one more paragraph.
  const tall = (px: number) => Math.round(px * s.photoSize / 100);
  const extra = (input.extra || "").trim();
  const extraLine = (color: string) => (extra ? `<p class="isi" style="color:${color}">${esc(extra)}</p>` : "");
  const reels = input.layout.startsWith("reels-");
  const height = reels ? 1920 : 1440;
  const top = reels ? 320 : 80;
  const slots: Slots = { on: input.imageSlots === true, slideId: input.slideId };
  const headline = formatEditorialText(input.headline ?? "");
  const summary = (input.summary || "").trim();
  const badge = (input.badge || "").trim();
  const source = (input.source || "").trim();
  const main: Photo = { url: input.imageUrl, x: input.cropX, y: input.cropY, key: "image", label: "Foto" };
  const second: Photo = { url: input.secondaryImageUrl, x: input.secondaryCropX, y: input.secondaryCropY, key: "secondaryImage", label: "Foto kedua" };
  // Text on the red panels: cream with pink and yellow accents (Sambal); a dark-on-red palette keeps its own.
  const onRed = p.onUtama;
  const softOnRed = p.onUtama === p.krem ? p.sorot : p.onUtama;
  const sourceLine = source ? `<p class="src" style="color:${SOURCE_ON_LIGHT}">Sumber: ${esc(source)}</p>` : "";

  let background = p.arang;
  let accent = p.utama;
  let parts = "";
  const layout = input.layout;
  const slide = layout === "carousel-foto" ? (["cover", "quote", "closing"].includes(input.slideType || "cover") ? input.slideType || "cover" : "item") : "single";

  if (layout === "berita-penuh" || (layout === "carousel-foto" && slide === "cover")) {
    // 14:3 Berita · Foto penuh / 14:67 Carousel 1 · Cover: the photo fills the frame, a red panel holds the title.
    const cover = layout === "carousel-foto";
    accent = cover && p.onUtama === p.krem ? p.sorot : p.accentOnUtama;
    const meta = cover ? badge : [badge, source].filter(Boolean).join(" · ");
    parts = `${photo(slots, main, box(0, 0, 1080, 1440))}
      ${cover ? number(p, input) : label(p, input.brandTagline || "KABAR TERKINI", "merah", s.label, top)}
      <div class="panel fit" style="left:${u(80)};bottom:${u(80)};width:${u(920)};max-height:${u(1128)};padding:${u(48)};gap:${u(cover ? 20 : 24)};background:${p.utama};color:${onRed}">
        ${meta ? `<p class="meta" style="color:${softOnRed}">${esc(meta)}</p>` : ""}
        <h1 class="hs" style="font-size:${t(title(cover ? 96 : 84))}">${headline}</h1>
        ${cover ? `<p class="swipe">${esc(summary || "Geser →")}</p>` : ""}
      </div>`;
  } else if (layout === "berita-atas") {
    // 14:14 Berita · Foto atas: photo 820 high, then meta, title, summary and source on cream.
    background = p.krem;
    parts = `${photo(slots, main, box(0, 0, 1080, tall(820)))}
      ${label(p, input.brandTagline || "KABAR TERKINI", "merah", s.label, top)}
      <div class="col fit" style="left:${u(80)};top:${u(tall(820) + 60)};bottom:${u(80)};width:${u(920)};gap:${u(28)};color:${p.arang}">
        ${badge ? `<p class="meta" style="color:${p.utama}">${esc(badge)}</p>` : ""}
        <h1 class="hs" style="font-size:${t(title(80))}">${headline}</h1>
        ${summary ? `<p class="isi" style="color:${p.muted}">${esc(summary)}</p>` : ""}${extraLine(p.muted)}
        ${sourceLine}
      </div>`;
  } else if (layout === "fakta-angka") {
    // 14:27 Fakta · Foto + angka: photo 880 high, a 180 px number, the fact and its source on charcoal.
    accent = p.sorot;
    parts = `${photo(slots, main, box(0, 0, 1080, tall(880)))}
      ${label(p, badge || "FAKTA", "kunyit", s.label, top)}
      <div class="col fit" style="left:${u(80)};top:${u(tall(880) + 50)};bottom:${u(80)};width:${u(920)};gap:${u(20)};color:${p.krem}">
        ${summary ? `<p class="angka" style="color:${p.accentOnArang}">${esc(summary)}</p>` : ""}
        <h1 class="hs" style="font-size:${t(title(56))}">${headline}</h1>${extraLine(SOFT_ON_DARK)}
        ${source ? `<p class="src" style="color:${SOFT_ON_DARK}">Sumber: ${esc(source)}</p>` : ""}
      </div>`;
  } else if (layout === "fakta-gelembung" || (layout === "carousel-foto" && slide === "quote")) {
    // 14:39 Fakta · Foto gelembung: the photo in a speech bubble on red, an italic opener and the fact.
    background = p.utama;
    accent = p.accentOnUtama;
    parts = `${photo(slots, main, box(80, 200, 920, 884.6), true)}
      ${layout === "carousel-foto" ? number(p, input) : label(p, badge || "FAKTA", "krem", s.label, top)}
      <div class="panel fit" style="left:${u(80)};bottom:${u(80)};width:${u(920)};max-height:${u(276)};gap:${u(12)};color:${onRed}">
        <p class="opener" style="color:${softOnRed}">${esc(summary || "Tahukah kamu?")}</p>
        <h1 class="hs" style="font-size:${t(title(56))}">${headline}</h1>
      </div>`;
  } else if (layout === "dulu-sekarang") {
    // 14:51 Fakta · Dulu vs Sekarang: two photos split by 8 px of charcoal, a label on each, "vs" on the seam.
    parts = `${photo(slots, { ...main, label: "Foto dulu" }, box(0, 0, 1080, 716))}
      ${photo(slots, { ...second, label: "Foto sekarang" }, box(0, 724, 1080, 716))}
      ${label(p, badge || "NOSTALGIA", "jambu", s.label, top)}
      <span class="label photo-label" style="left:${u(80)};top:${u(564)};background:${p.krem};color:${p.arang}">${esc(plain(input.headline) || "DULU")}</span>
      <span class="label photo-label" style="left:${u(80)};top:${u(1288)};background:${p.utama};color:${p.onUtama}">${esc(plain(summary) || "SEKARANG")}</span>
      <span class="vs" style="${box(840, 640, 160, 160)};background:${p.label};color:${p.labelText}">vs</span>`;
  } else if (layout === "carousel-foto" && slide === "item") {
    // 14:78 / 14:89 / 14:100: a numbered item with its photo above, full-bleed or as two photos.
    const kind = bincangItemPhoto(input.itemPhoto, input.slideNumber);
    const full = kind === "penuh";
    background = full ? p.arang : p.krem;
    const ink = full ? p.krem : p.arang;
    accent = full ? p.accentOnArang : p.utama;
    const photos = kind === "dua"
      ? `${photo(slots, { ...main, label: "Foto kiri" }, box(0, 0, 536, tall(960)))}${photo(slots, { ...second, label: "Foto kanan" }, box(544, 0, 536, tall(960)))}`
      : photo(slots, main, box(0, 0, 1080, full ? 1440 : tall(900)));
    const text = `<p class="item-n" style="color:${accent}">${esc(input.numberText?.trim() || pad((input.slideNumber || 2) - 1))}</p>
        <h1 class="hserif" style="font-size:${t(title(72))};color:${ink}">${headline}</h1>
        ${summary ? `<p class="isi" style="color:${full ? SOFT_ON_DARK : p.muted}">${esc(summary)}</p>` : ""}${extraLine(full ? SOFT_ON_DARK : p.muted)}
        ${source ? `<p class="src" style="color:${full ? SOFT_ON_DARK : SOURCE_ON_LIGHT}">Sumber: ${esc(source)}</p>` : ""}`;
    parts = `${photos}${number(p, input)}
      ${full
        ? `<div class="panel fit" style="left:0;bottom:0;width:100%;max-height:${u(1208)};padding:${u(80)};gap:${u(16)};background:${p.arang};border-radius:0">${text}</div>`
        : `<div class="col fit" style="left:${u(80)};top:${u(kind === "dua" ? tall(960) + 50 : tall(900) + 50)};bottom:${u(80)};width:${u(920)};gap:${u(16)}">${text}</div>`}`;
  } else if (layout === "carousel-foto") {
    // 14:113 Carousel 5 · Ajakan: a small bubble photo, the call and a red button on charcoal.
    accent = p.accentOnArang;
    parts = `${photo(slots, main, box(80, 200, 559.52, 538), true)}${number(p, input)}
      <div class="panel fit" style="left:${u(80)};bottom:${u(80)};width:${u(920)};max-height:${u(560)};gap:${u(40)};color:${p.krem}">
        <h1 class="hs" style="font-size:${t(title(96))}">${headline}</h1>
        <span class="button" style="background:${p.utama};color:${p.onUtama}">${esc(summary || "Simpan & bagikan")}</span>
      </div>`;
  } else if (layout === "reels-review") {
    // 19:27 Reels · Review foto penuh: full photo, a red title panel ending on the caption zone (y 1500).
    accent = p.accentOnUtama;
    parts = `${photo(slots, main, box(0, 0, 1080, 1920))}
      ${label(p, badge || "FILM", "kunyit", s.label, top)}
      <div class="panel fit" style="left:${u(80)};bottom:${u(420)};width:${u(920)};max-height:${u(1068)};padding:${u(48)};gap:${u(16)};background:${p.utama};color:${onRed}">
        <h1 class="hs" style="font-size:${t(title(110))}">${headline}</h1>
        ${summary ? `<p class="hserif" style="font-size:${t(64)};line-height:1.2">${formatEditorialText(summary)}</p>` : ""}
      </div>`;
  } else if (layout === "reels-ngobrol") {
    // 19:40 Reels · Ngobrol bareng: the guest in a bubble, their name in italic serif, the topic below.
    accent = p.sorot;
    parts = `${photo(slots, main, box(140, 480, 799.76, 769), true)}
      ${label(p, badge || "NGOBROL BARENG", "jambu", s.label, top)}
      <div class="panel fit center" style="left:${u(80)};bottom:${u(420)};width:${u(920)};max-height:${u(250)};gap:${u(16)};color:${p.krem}">
        <h1 class="guest" style="font-size:${t(title(110))}">${headline}</h1>
        ${summary ? `<p class="topic" style="color:${SOFT_ON_DARK}">${esc(summary)}</p>` : ""}
      </div>`;
  } else {
    // 19:54 Reels · Kenapa sih: photo 1060 high, the question on cream above the caption zone.
    background = p.krem;
    parts = `${photo(slots, main, box(0, 0, 1080, tall(1060)))}
      ${label(p, badge || "KENAPA SIH?", "kunyit", s.label, top)}
      <div class="panel fit" style="left:${u(80)};bottom:${u(420)};width:${u(920)};max-height:${u(400)};color:${p.arang}">
        <h1 class="hs" style="font-size:${t(title(96))}">${headline}</h1>
      </div>`;
  }

  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${BINCANG_FONT_FACES}${INTER_FONT_FACE}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:Inter,Arial,sans-serif}
  main{position:relative;width:100%;aspect-ratio:1080/${height};overflow:hidden}
  h1,p{margin:0}
  .slot{position:absolute;height:${u(72)};display:flex;align-items:center;z-index:2}
  .slot-left{left:${u(80)}}.slot-right{right:${u(80)}}
  .bubble{height:${u(72)};width:auto;display:block}
  .wordmark{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;font-size:${u(44)};letter-spacing:-.05em;line-height:1;white-space:nowrap}
  .wordmark em{font-family:'EB Garamond',serif;font-style:italic;font-weight:500;font-size:1.159em}
  .label{display:inline-flex;align-items:center;height:${u(72)};padding:0 ${u(30)};border-radius:${u(36)};font-weight:700;font-size:${u(30)};letter-spacing:.06em;text-transform:uppercase;white-space:nowrap}
  .photo-label{position:absolute;z-index:2}
  .num{font-weight:600;font-size:${u(32)}}
  .ph{position:absolute;overflow:hidden;background:${EMPTY_FILL}}
  .ph img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .ph.empty{display:grid;place-items:center}.hint{font-weight:500;font-size:${u(32)};color:${EMPTY_HINT}}
  .ph-bubble{clip-path:url(#nk-bubble)}
  .col,.panel{position:absolute;display:flex;flex-direction:column;align-items:stretch;overflow-wrap:anywhere;z-index:1}
  .panel{border-radius:${u(24)}}.panel.center{text-align:center}
  .hs{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;line-height:.92;letter-spacing:-.04em;text-wrap:pretty}
  .hs strong,.hs em{font-family:'EB Garamond',serif;font-style:italic;font-weight:500;font-size:1.155em;color:${accent}}
  .hserif{font-family:'EB Garamond',serif;font-style:italic;font-weight:600;line-height:1}
  .hserif strong,.hserif em{font-weight:700;color:${accent}}
  .meta{font-weight:700;font-size:${t(28)};letter-spacing:.06em;text-transform:uppercase}
  .isi{font-size:${t(34)};line-height:1.4;white-space:pre-line}
  .src{font-weight:500;font-size:${t(26)}}
  .swipe{font-weight:700;font-size:${t(32)};text-align:right}
  .angka{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;font-size:${t(180)};line-height:.9;letter-spacing:-.05em}
  .opener{font-family:'EB Garamond',serif;font-style:italic;font-weight:500;font-size:${t(56)};line-height:1.3}
  .item-n{font-family:'Bricolage Grotesque',sans-serif;font-weight:800;font-size:${t(100)};line-height:.9;letter-spacing:-.05em}
  .button{align-self:flex-start;padding:${u(24)} ${u(40)};border-radius:999px;font-weight:700;font-size:${t(34)};white-space:nowrap}
  .vs{position:absolute;z-index:2;border-radius:50%;display:flex;align-items:center;justify-content:center;font-family:'EB Garamond',serif;font-style:italic;font-weight:600;font-size:${u(80)};line-height:1;padding-bottom:${u(12)}}
  .guest{font-family:'EB Garamond',serif;font-style:italic;font-weight:500;line-height:1}
  .guest strong,.guest em{font-weight:700;color:${accent}}
  .topic{font-weight:500;font-size:${t(40)}}
  ${titleFontCss(s.titleFont, "Inter")}</style>${imageSlotHead(slots.on)}</head><body><svg width="0" height="0" style="position:absolute" aria-hidden="true"><clipPath id="nk-bubble" clipPathUnits="objectBoundingBox"><path d="${BUBBLE_CLIP}"></path></clipPath></svg>
  <main class="nk nk-foto nk-${layout}${slide === "single" ? "" : ` nk-${slide}`}" data-design="bincang" style="background:${background}">
    ${parts}
    ${logo(p, s.logo, top, input.brandName)}
  </main>
  <script>(async()=>{try{await document.fonts.ready;if(${s.autoFit}){const boxes=[...document.querySelectorAll('.fit')];const need=b=>{const kids=[...b.children],cs=getComputedStyle(b);if(!kids.length)return 0;const last=kids[kids.length-1];return last.offsetTop+last.offsetHeight-kids[0].offsetTop+parseFloat(cs.paddingTop)+parseFloat(cs.paddingBottom);};const room=b=>{const max=parseFloat(getComputedStyle(b).maxHeight);return Number.isNaN(max)?b.clientHeight:max;};const over=()=>boxes.some(b=>need(b)>room(b)+1);let k=1;document.documentElement.style.removeProperty('--k');while(over()&&k>0.4){k=Math.round((k-0.03)*100)/100;document.documentElement.style.setProperty('--k',k);}}}finally{document.body.dataset.layoutReady='true';}})();</script></body></html>`;
}
