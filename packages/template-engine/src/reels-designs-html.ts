/**
 * Overlay documents of the reels designs (reels-designs.ts): one script-free HTML per design with
 * its static parts in two layers (`data-part`), shared by the editor preview (one iframe per layer)
 * and the renderer's transparent captures (one PNG per layer):
 *  - under: drawn below the clips (the background colour, Quote's dimming and the clip's shadow);
 *  - over:  drawn above the clips (logos, texts, labels, VS, the facts card, the footer).
 * The animated units (Quote's words, Facts' contents, `data-unit`, id `rd-unit-<n>`) sit in the over
 * layer: the preview sets their opacity per frame, the renderer captures each one on its own and
 * ffmpeg fades it in and out (reelsUnitAnimations). Logos and the social footer come from the
 * workspace brand (BrandRenderAssets); every font is a local file (Inter, Noto Serif JP, Noto Sans
 * JP, Oswald from /fonts/lyrics, or data URIs in the renderer).
 */
import { brandLogos, brandSocialFooterHtml, type BrandRenderAssets } from "./brand";
import { CJK_CHAR } from "./timed-text";
import { LYRICS_FONT_URL, lyricsFont } from "./lyrics-fonts";
import { boldRuns } from "./music-layouts";
import {
  compareVsBox, quoteCreditLine, quoteTokenRuns, quoteTokens, quoteUnits, reelsClips, reelsDesignKind, reelsUnitAnimations, resolveReelsDesign, unitElementId, unitOpacity, validateReelsDesign,
  type ReelsDesignConfig, type ReelsFact,
} from "./reels-designs";

export type ReelsDesignLayer = "all" | "under" | "over";
/**
 * Brand images and fonts. `fonts` maps "<stem>-<Regular|Bold>" to a URL (the renderer passes data
 * URIs); without it the bundled /fonts/lyrics files are linked.
 */
export type ReelsDesignAssets = BrandRenderAssets & { fonts?: Record<string, string> };

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));
const rgba = (hex: string, opacity: number) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${opacity})`;
export const REELS_SANS = "Inter,'Noto Sans JP',sans-serif";
const SERIF = "'Noto Serif JP',serif";
const px = (value: number) => `${Math.round(value * 100) / 100}px`;

/** CSS font stack of the quote font. */
export function quoteFontStack(family: string): string {
  return family === "Noto Serif JP" ? SERIF : family === "Noto Sans JP" ? "'Noto Sans JP',sans-serif" : REELS_SANS;
}

/** Texts drawn in the overlay (to decide which Japanese faces it needs). */
function overlayTexts(c: ReelsDesignConfig): string[] {
  const kind = reelsDesignKind(c);
  if (kind === "quote") return [c.quoteText, c.quoteOriginal, c.quoteSubtext, quoteCreditLine(c)];
  if (kind === "compare") return [c.headline, c.caption, c.labelA, c.labelB];
  return [c.factLabel, ...((c.facts || []) as ReelsFact[]).flatMap((fact) => [fact.title, fact.body, fact.source])];
}
/** Font families the overlay draws besides Inter (the files the preview loads and the renderer embeds). */
export function reelsDesignFonts(config: ReelsDesignConfig): string[] {
  const c = resolveReelsDesign(config);
  const kind = reelsDesignKind(c);
  const japanese = overlayTexts(c).some((value) => CJK_CHAR.test(String(value ?? "")));
  const out = new Set<string>();
  if (kind === "quote") {
    out.add("Noto Serif JP");
    if (c.quoteFont !== "Inter") out.add(c.quoteFont);
  }
  if (kind === "compare" && c.showVs) out.add("Oswald");
  if (japanese) out.add("Noto Sans JP");
  return [...out];
}
function fontFaces(assets: ReelsDesignAssets, families: string[]): string {
  const inter = `@font-face{font-family:Inter;src:url('${esc(assets.font)}') format('woff2');font-weight:100 900;font-display:block}`;
  return inter + families.map((family) => {
    const font = lyricsFont(family);
    if (!font.stem || font.family !== family) return "";
    return [400, 700].map((weight) => {
      const file = `${font.stem}-${weight === 700 ? "Bold" : "Regular"}`;
      return `@font-face{font-family:'${font.family}';src:url('${esc(assets.fonts?.[file] ?? `${LYRICS_FONT_URL}/${file}.woff2`)}') format('woff2');font-weight:${weight};font-style:normal;font-display:block}`;
    }).join("");
  }).join("");
}

/** The brand logos in a centred row (Highlight's row: a height per logo, a gap). */
function logoRow(c: ReelsDesignConfig, assets: ReelsDesignAssets): string {
  const images = brandLogos(assets, c.logoType).map((logo) => `<img src="${esc(logo.src)}" alt="" style="display:block;height:${c.logoHeight}px;width:auto;max-width:none;object-fit:contain">`).join("");
  return `<div id="rd-logo" style="position:absolute;top:${c.logoTop}px;left:${c.logoX}px;width:1080px;display:flex;flex-wrap:nowrap;justify-content:center;align-items:center;gap:${c.logoGap}px">${images}</div>`;
}
const boxCss = (b: { left: number; top: number; width: number; height: number }) => `left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px`;
const unitStyle = (opacity: number | undefined) => opacity === undefined ? "" : ` style="opacity:${opacity}"`;

/**
 * The social footer at the bottom (Facts, Quote). `tone` recolours it for the background: "light"
 * draws it white (dark backgrounds), "dark" black; without a tone the brand image keeps its colours.
 */
function footerHtml(c: ReelsDesignConfig, assets: ReelsDesignAssets, tone?: "light" | "dark"): string {
  if (c.footerType === "none") return "";
  const ink = tone === "light" ? "#FFFFFF" : "#111111";
  const filter = tone === "light" ? ";filter:brightness(0) invert(1)" : tone === "dark" ? ";filter:brightness(0)" : "";
  const inner = assets.socialFooter
    ? `<img src="${esc(assets.socialFooter)}" alt="" style="display:block;height:${c.footerHeight}px;width:auto;max-width:1000px;object-fit:contain${filter}">`
    : brandSocialFooterHtml(assets.brand, { fontSize: px(c.footerHeight * 0.6), color: ink });
  return inner ? `<div id="rf-footer" style="position:absolute;left:0;right:0;bottom:${c.footerBottom}px;display:flex;justify-content:center"><div style="max-width:1000px">${inner}</div></div>` : "";
}

function quoteLayers(c: ReelsDesignConfig, assets: ReelsDesignAssets, opacity: (index: number) => number | undefined) {
  const clip = reelsClips(c)[0];
  const s = c.textScale;
  const tokens = quoteTokens(c.quoteText);
  const sep = (value: string) => value === "\n" ? "<br>" : value;
  // **bold** words: the bold colour (the whole quote is already weight 700).
  const word = (token: (typeof tokens)[number]) => quoteTokenRuns(token).map((run) => run.bold ? `<span style="color:${c.quoteBoldColor}">${esc(run.text)}</span>` : esc(run.text)).join("");
  const words = quoteUnits(tokens).map((unit, index) => {
    const inner = unit.map((token, k) => (k ? sep(tokens[token].sep) : "") + word(tokens[token])).join("");
    return `${sep(tokens[unit[0]].sep)}<span id="${unitElementId(index)}" data-unit="${index}"${unitStyle(opacity(index))}>${inner}</span>`;
  }).join("");
  const credit = quoteCreditLine(c);
  const mark = c.showMark ? `<div id="rq-mark" style="height:${px(c.markSize * s * 0.725)};margin-left:${px(-0.07 * c.markSize * s)};font:700 ${px(c.markSize * s)}/1 ${SERIF};color:${c.accentColor}">“</div>` : "";
  // Background: the clip's blurred copy (drawn below by ffmpeg / the preview) darkened, or one colour.
  const background = c.bgMode === "color"
    ? `<div style="position:absolute;inset:0;background:${c.bgColor}"></div>`
    : `<div style="position:absolute;inset:0;background:linear-gradient(${rgba("#000000", Math.min(1, c.bgDim * 0.89))},${rgba("#000000", Math.min(1, c.bgDim * 1.156))})"></div>`;
  const subtext = String(c.quoteSubtext ?? "").trim();
  const under = background
    + (c.coverShadow ? `<div style="position:absolute;${boxCss(clip.box)};border-radius:${clip.radius}px;background:#000;box-shadow:0 30px 80px rgba(0,0,0,.73)"></div>` : "");
  const over = logoRow(c, assets)
    + `<div id="rq-text" style="position:absolute;left:${c.textX}px;top:${c.textTop}px;width:${c.textWidth}px">${mark}`
    + (tokens.length ? `<div id="rq-quote" style="font:700 ${px(c.quoteSize * s)}/${c.quoteLineHeight} ${quoteFontStack(c.quoteFont)};color:${c.quoteColor};overflow-wrap:anywhere">${words}</div>` : "")
    + (subtext ? `<div id="rq-sub" style="margin-top:${px(24 * s)};font:500 ${px(c.subtextSize * s)}/1.3 ${REELS_SANS};color:${rgba(c.subtextColor, c.subtextOpacity)};overflow-wrap:anywhere;white-space:pre-line">${esc(subtext)}</div>` : "")
    + (String(c.quoteOriginal ?? "").trim() ? `<div id="rq-original" style="margin-top:${px(40 * s)};font:400 ${px(c.originalSize * s)} ${SERIF};color:${rgba(c.originalColor, c.originalOpacity)};overflow-wrap:anywhere;white-space:pre-line">${esc(String(c.quoteOriginal).trim())}</div>` : "")
    + (credit ? `<div id="rq-credit" style="margin-top:${px(44 * s)};font:700 ${px(c.creditSize * s)} ${REELS_SANS};color:${c.accentColor};overflow-wrap:anywhere">${esc(credit)}</div>` : "")
    + `</div>`
    + footerHtml(c, assets, c.footerTone === "dark" ? "dark" : "light");
  return { under, over };
}

function compareLayers(c: ReelsDesignConfig, assets: ReelsDesignAssets) {
  const [a, b] = reelsClips(c);
  const highlight = (inner: string) => `<span style="background:${c.highlightColor};color:${c.highlightInk};padding:0 .207em;border-radius:.138em;-webkit-box-decoration-break:clone;box-decoration-break:clone">${inner}</span>`;
  const headlineText = String(c.headline ?? "").trim();
  const headline = headlineText ? `<div id="rc-headline" style="position:absolute;left:${(1080 - c.headlineWidth) / 2 + c.headlineX}px;top:${c.headlineTop}px;width:${c.headlineWidth}px;text-align:center;font:800 ${c.headlineSize}px/1.15 ${REELS_SANS};color:${c.headlineColor};overflow-wrap:anywhere">`
    + boldRuns(headlineText).map((run) => run.bold ? highlight(esc(run.text)) : esc(run.text)).join("").replace(/\n/g, "<br>") + `</div>` : "";
  const label = (id: string, value: string, frame: typeof a, x: number, y: number, bg: string) => c.showLabels && String(value ?? "").trim()
    ? `<div id="${id}" style="position:absolute;left:${frame.box.left + x}px;top:${frame.box.top + y}px;max-width:${Math.max(120, 1080 - frame.box.left - x)}px"><span style="display:inline-block;background:${bg};color:${c.labelInk};font:800 ${c.labelSize}px/1.21 ${REELS_SANS};padding:${px(c.labelSize * 0.3125)} ${px(c.labelSize * 0.75)};border-radius:999px;white-space:nowrap">${esc(String(value).trim())}</span></div>` : "";
  const vsBox = compareVsBox(c);
  const vs = c.showVs ? `<div id="rc-vs" style="position:absolute;${boxCss(vsBox)};border-radius:${px(vsBox.height / 2)};background:${c.vsColor};color:${c.vsInk};display:grid;place-items:center;font:700 ${c.vsSize}px/1 Oswald,${REELS_SANS};box-shadow:0 ${px(c.vsSize * 0.156)} ${px(c.vsSize * 0.47)} rgba(0,0,0,.6)">VS</div>` : "";
  const captionText = String(c.caption ?? "").trim();
  const caption = captionText ? `<div id="rc-caption" style="position:absolute;left:${(1080 - c.captionWidth) / 2}px;top:${c.captionTop}px;width:${c.captionWidth}px;text-align:center;font:500 ${c.captionSize}px/1.35 ${REELS_SANS};color:${c.captionColor};overflow-wrap:anywhere">${esc(captionText)}</div>` : "";
  return {
    under: `<div style="position:absolute;inset:0;background:${c.bgColor}"></div>`,
    over: logoRow(c, assets) + headline + label("rc-label-a", c.labelA, a, c.labelAX, c.labelAY, c.labelABg) + label("rc-label-b", c.labelB, b, c.labelBX, c.labelBY, c.labelBBg) + vs + caption,
  };
}

function factsLayers(c: ReelsDesignConfig, assets: ReelsDesignAssets, opacity: (index: number) => number | undefined) {
  const s = c.cardScale;
  const facts = (c.facts || []) as ReelsFact[];
  const left = (1080 - c.cardWidth) / 2 + c.cardX;
  const dots = (active: number) => c.showDots ? `<span style="display:flex;gap:${px(12 * s)};align-items:center">${facts.map((_, i) => `<i style="display:block;width:${px((i === active ? 54 : 18) * s)};height:${px(18 * s)};border-radius:${px(9 * s)};background:${i <= active ? c.accentColor : c.dotColor}"></i>`).join("")}</span>` : "";
  const content = facts.map((fact, i) => `<div id="${unitElementId(i)}" data-unit="${i}" style="grid-area:1/1;min-width:0${opacity(i) === undefined ? "" : `;opacity:${opacity(i)}`}">`
    + `<div style="display:flex;justify-content:space-between;align-items:center;gap:${px(20 * s)}"><span style="display:inline-block;background:${c.accentColor};color:${c.badgeInk};font:800 ${px(32 * s)}/1.21 ${REELS_SANS};padding:${px(10 * s)} ${px(24 * s)};border-radius:999px;white-space:nowrap">${esc(`${String(c.factLabel ?? "").trim() || "FAKTA"} #${i + 1}`)}</span>${dots(i)}</div>`
    + (fact.title.trim() ? `<div style="font:800 ${px(c.titleSize * s)}/1.15 ${REELS_SANS};color:${c.titleColor};margin-top:${px(34 * s)};overflow-wrap:anywhere">${esc(fact.title.trim())}</div>` : "")
    + (fact.body.trim() ? `<div style="font:500 ${px(c.bodySize * s)}/1.45 ${REELS_SANS};color:${c.bodyColor};margin-top:${px(24 * s)};overflow-wrap:anywhere;white-space:pre-line">${esc(fact.body.trim())}</div>` : "")
    + (fact.source.trim() ? `<div style="font:500 ${px(c.sourceSize * s)} ${REELS_SANS};color:${c.sourceColor};margin-top:${px(30 * s)};overflow-wrap:anywhere">Sumber: ${esc(fact.source.trim())}</div>` : "")
    + `</div>`).join("");
  const card = `<section id="rf-card" style="position:absolute;left:${left}px;top:${c.cardTop}px;width:${c.cardWidth}px;padding:${px(50 * s)} ${px(54 * s)};border-radius:${c.cardRadius}px;background:${c.cardBg};${c.cardShadow ? "box-shadow:0 30px 70px rgba(43,16,85,.12);" : ""}display:grid">${content}</section>`;
  const footer = footerHtml(c, assets);
  return { under: `<div style="position:absolute;inset:0;background:${c.bgColor}"></div>`, over: logoRow(c, assets) + card + footer };
}

/**
 * The overlay document. `part` shows one layer (the other stays in the layout, hidden) or both;
 * `at` (seconds, with `duration`) bakes the units' opacity at that time (thumbnails, the preview's
 * first frame); `sample` draws an image in each clip's place (template thumbnails).
 */
export function renderReelsDesignHtml(config: ReelsDesignConfig, part: ReelsDesignLayer, assets: ReelsDesignAssets, options: { at?: number; duration?: number; sample?: string } = {}): string {
  const c = resolveReelsDesign(config);
  const issue = validateReelsDesign(c);
  if (issue) throw new Error(issue);
  const kind = reelsDesignKind(c);
  const animations = options.at === undefined ? [] : reelsUnitAnimations(c, options.duration ?? c.mediaDuration);
  const opacity = (index: number) => {
    const animation = animations.find((item) => item.id === unitElementId(index));
    return animation ? unitOpacity(animation, options.at!) : undefined;
  };
  const l = kind === "quote" ? quoteLayers(c, assets, opacity) : kind === "compare" ? compareLayers(c, assets) : factsLayers(c, assets, opacity);
  const sample = options.sample && part === "all" ? reelsClips(c).map((clip) => `<img src="${esc(options.sample)}" alt="" style="position:absolute;${boxCss(clip.box)};object-fit:cover;object-position:${clip.focusX}% ${clip.focusY}%;border-radius:${clip.radius}px">`).join("") : "";
  const layer = (name: "under" | "over") => `<div class="rd-layer" data-part="${name}"${part !== "all" && part !== name ? ' style="visibility:hidden"' : ""}>${l[name]}</div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaces(assets, reelsDesignFonts(c))}*{box-sizing:border-box;margin:0;padding:0}html,body{width:1080px;height:1920px;background:transparent;overflow:hidden}body{position:relative;font-family:${REELS_SANS}}.rd-layer{position:absolute;inset:0}</style></head><body data-design="${kind}">${layer("under")}${sample}${layer("over")}</body></html>`;
}

/** DOM check after fonts and images load (preview and capture): every part stays on the canvas. */
export function reelsDesignOverflow(doc: Document): string | null {
  const names: Record<string, string> = { "rd-logo": "Logo", "rq-text": "Kutipan", "rc-headline": "Judul", "rc-label-a": "Label A", "rc-label-b": "Label B", "rc-vs": "VS", "rc-caption": "Keterangan", "rf-card": "Kartu fakta", "rf-footer": "Footer" };
  for (const [id, name] of Object.entries(names)) {
    const el = doc.getElementById(id);
    if (!el) continue;
    const rects = id === "rd-logo" ? Array.from(el.children).map((child) => child.getBoundingClientRect()) : [el.getBoundingClientRect()];
    if (!rects.length) continue;
    const left = Math.min(...rects.map((r) => r.left)), top = Math.min(...rects.map((r) => r.top));
    const right = Math.max(...rects.map((r) => r.right)), bottom = Math.max(...rects.map((r) => r.bottom));
    if (left < -2 || top < -2 || right > 1082 || bottom > 1922) return `${name} keluar dari kanvas. Geser atau perkecil.`;
  }
  return null;
}
