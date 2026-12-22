import { escapeEditorialText as esc } from "./editorial-designs";
import { editorialFontCss } from "./editorial-style";
import { contrastRatio, luminance } from "./brand-setup";
import type { StoryBackground } from "@ngomten/shared/src/story-settings";

/**
 * "Post baru" story (1080 × 1920) for a feed post that was just published: the post's picture on a
 * blurred copy of itself, the brand logo and a label. The returned sticker rectangle (fractions of
 * the story) is where Instagram's tappable post sticker goes, exactly over the drawn card.
 */
export interface ShareStoryInput {
  imageUrl: string;
  /** width / height of the post picture. */
  aspect: number;
  logoUrl?: string;
  label?: string;
  hint?: string;
  accent?: string;
  accentText?: string;
  /** A flat background instead of the blurred picture (resolveStoryLook). */
  backgroundColor?: string | null;
  /** The line under the card (white on the blur). */
  textColor?: string;
  fontOrigin?: string;
}

const HEX = /^#[0-9a-f]{6}$/i;
const NEAR_BLACK = "#0B0B0F";
const WHITE = "#FFFFFF";
/** At or below this luminance white reads better than near-black (equal contrast point). */
const DARK_LIMIT = 0.179;

/** WCAG relative luminance of a #RRGGBB colour; null for anything else. */
export function relativeLuminance(hex: string): number | null {
  return HEX.test(hex) ? luminance(hex) : null;
}

export interface StoryLookBrand { ink?: string; accent?: string; highlight?: string; hasDarkLogo: boolean }
export interface StoryLook { backgroundColor: string | null; textColor: string; logo: "normal" | "dark"; labelColor: string; labelTextColor: string }

/**
 * How a Story card looks for its background choice: the blurred post picture (today's look), the
 * brand's darkest dark colour (near-black when the palette has none, as in light-on-dark palettes
 * where the ink is light), or the person's own colour. The line under the card is whichever of
 * white and near-black reads better; the logo is the dark-background version on a dark colour.
 */
export function resolveStoryLook(background: StoryBackground, brand: StoryLookBrand): StoryLook {
  const labelBase = [brand.highlight, brand.accent].find((value) => value && HEX.test(value))?.toUpperCase() || "#F1FF32";
  const inkText = brand.ink && HEX.test(brand.ink) ? brand.ink.toUpperCase() : "#000000";
  // The brand's ink on the pill when it reads (4.5:1), else white or near-black, whichever reads better.
  const labelText = contrastRatio(labelBase, inkText) >= 4.5 ? inkText : readableOn(labelBase);
  if (background.kind === "blur") return { backgroundColor: null, textColor: WHITE, logo: "normal", labelColor: labelBase, labelTextColor: labelText };
  let color = NEAR_BLACK;
  if (background.kind === "color" && HEX.test(background.color)) color = background.color.toUpperCase();
  if (background.kind === "brand") {
    const dark = [brand.ink, brand.accent, brand.highlight]
      .filter((value): value is string => Boolean(value && HEX.test(value)))
      .map((value) => value.toUpperCase())
      .filter((value) => luminance(value) <= DARK_LIMIT)
      .sort((a, b) => luminance(a) - luminance(b));
    color = dark[0] || NEAR_BLACK;
  }
  const textColor = readableOn(color);
  const isDark = textColor === WHITE;
  // A pill that hardly stands out from the background (under 2:1) takes the line's colour instead.
  const pillLost = contrastRatio(labelBase, color) < 2;
  return {
    backgroundColor: color, textColor, logo: isDark && brand.hasDarkLogo ? "dark" : "normal",
    labelColor: pillLost ? textColor : labelBase, labelTextColor: pillLost ? color : labelText,
  };
}

/** White or near-black, whichever reads better on this colour. */
function readableOn(color: string): string {
  return contrastRatio(color, WHITE) >= contrastRatio(color, NEAR_BLACK) ? WHITE : NEAR_BLACK;
}

export interface StorySticker { x: number; y: number; width: number; height: number }

/**
 * The line under the card. "Ketuk untuk lihat post" only when Instagram's post sticker covers the
 * card (session accounts); a Story posted with a Meta token has no sticker, so it points to the
 * profile instead.
 */
export function shareStoryHint(opts: { tappable: boolean; username?: string | null; /** A Facebook Page's name: its Story points to the Page. */ page?: string | null }): string {
  if (opts.tappable) return "Ketuk untuk lihat post";
  if (opts.page) return `Lihat post lengkapnya di Halaman ${opts.page.trim()}`;
  const username = String(opts.username || "").replace(/^@+/, "").trim();
  return username ? `Lihat post lengkapnya di profil @${username}` : "Lihat post lengkapnya di profil";
}

export function shareStoryLayout(aspect: number): { card: { left: number; top: number; width: number; height: number }; sticker: StorySticker } {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? Math.min(1.91, Math.max(0.5625, aspect)) : 0.8;
  const width = Math.round(Math.min(860, 1160 * ratio));
  const height = Math.round(width / ratio);
  const centerY = 1000;
  const card = { left: Math.round((1080 - width) / 2), top: Math.round(centerY - height / 2), width, height };
  return { card, sticker: { x: 0.5, y: centerY / 1920, width: width / 1080, height: height / 1920 } };
}

export function renderShareStoryHtml(input: ShareStoryInput): string {
  const { card } = shareStoryLayout(input.aspect);
  const px = (value: number) => `${+(value / 10.8).toFixed(4)}cqw`;
  const accent = input.accent || "#F1FF32";
  const accentText = input.accentText || "#000000";
  const flat = input.backgroundColor && HEX.test(input.backgroundColor) ? input.backgroundColor : null;
  const textColor = input.textColor && HEX.test(input.textColor) ? input.textColor : "#fff";
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${editorialFontCss(input.fontOrigin)}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:Inter,Arial,sans-serif;background:${flat || "#0B0B0F"}}
  main{position:relative;width:100%;aspect-ratio:9/16;overflow:hidden}
  .bg{position:absolute;inset:-6%;background:url("${esc(input.imageUrl)}") center/cover;filter:blur(${px(60)}) saturate(1.2) brightness(.55)}
  .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.35),rgba(0,0,0,.15) 40%,rgba(0,0,0,.5))}
  .top{position:absolute;left:0;right:0;top:${px(card.top - 210)};display:flex;flex-direction:column;align-items:center;gap:${px(28)}}
  .logo{height:${px(78)};max-width:${px(520)};object-fit:contain${flat ? "" : `;filter:drop-shadow(0 ${px(4)} ${px(14)} rgba(0,0,0,.4))`}}
  .label{padding:${px(14)} ${px(34)};border-radius:999px;background:${accent};color:${accentText};font-weight:800;font-size:${px(40)};letter-spacing:.06em;text-transform:uppercase}
  .card{position:absolute;left:${px(card.left)};top:${px(card.top)};width:${px(card.width)};height:${px(card.height)};border-radius:${px(28)};overflow:hidden;box-shadow:0 ${px(30)} ${px(90)} rgba(0,0,0,.55)}
  .card img{width:100%;height:100%;object-fit:cover;display:block}
  .hint{position:absolute;left:0;right:0;top:${px(card.top + card.height + 56)};padding:0 ${px(80)};text-align:center;color:${textColor};font-weight:600;font-size:${px(36)};line-height:1.3;opacity:.9}
  </style></head><body><main>
  ${flat ? "" : `<div class="bg"></div><div class="shade"></div>`}
  <div class="top">${input.logoUrl ? `<img class="logo" src="${esc(input.logoUrl)}" alt="">` : ""}<span class="label">${esc(input.label || "Post baru")}</span></div>
  <div class="card"><img src="${esc(input.imageUrl)}" alt=""></div>
  <div class="hint">${esc(input.hint || shareStoryHint({ tappable: true }))}</div>
  </main><script>(async()=>{try{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.complete?0:new Promise(r=>{i.onload=i.onerror=r})));}finally{document.body.dataset.layoutReady='true';}})();</script></body></html>`;
}
