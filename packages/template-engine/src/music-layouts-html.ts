/**
 * Overlay documents of the music layouts: one HTML per design with its static parts in layers
 * (`data-part`), shared by the editor preview (iframes, one per layer) and the renderer's
 * transparent captures (one PNG per layer):
 *  - under:   drawn below the clip (backgrounds, dimming, shadows, the progress track);
 *  - over:    drawn above the clip (logos, titles, player, pill, footer…);
 *  - credits: Anime Credit's title and credit block, faded in by ffmpeg;
 *  - record:  Vinyl's record (captured as its own image, turned with the label by ffmpeg);
 *  - knob:    Now Playing's progress knob (captured as its own image, moved by ffmpeg).
 * No scripts. Logos and the social footer come from the workspace brand (BrandRenderAssets).
 */
import { brandLogos, brandSocialFooterHtml, type BrandRenderAssets } from "./brand";
import { CJK_CHAR } from "./timed-text";
import { ASS_INTER_EM, musicCardTitle } from "./music-lyrics";
import { LYRICS_FONT_URL, lyricsFont } from "./lyrics-fonts";
import {
  THEME_LABELS, boldRuns, clockTime, lyricMeaningHeadline, musicLayoutKind, musicLayoutMediaBox, nowPlayingPlayer, resolveMusicLayout, validateMusicLayout, vinylLabelBox,
  type MusicLayoutConfig,
} from "./music-layouts";

export type MusicLayoutLayer = "all" | "under" | "over" | "credits" | "record" | "knob";
export const MUSIC_LAYOUT_LAYERS = ["under", "over", "credits", "record", "knob"] as const;
/**
 * Brand images and fonts. `lyricFonts` maps "<stem>-<Regular|Bold>" to a URL (the renderer passes
 * data URIs); without it the bundled /fonts/lyrics files are linked.
 */
export type MusicLayoutAssets = BrandRenderAssets & { lyricFonts?: Record<string, string> };

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));
const rgba = (hex: string, opacity: number) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${opacity})`;
const SANS = "Inter,'Noto Sans JP',sans-serif";
const SERIF = "'Noto Serif JP',serif";

/** The layers a layout uses (beside under and over). */
export function musicLayoutLayers(config: MusicLayoutConfig): MusicLayoutLayer[] {
  const kind = musicLayoutKind(resolveMusicLayout(config));
  return ["under", "over", ...(kind === "anime-credit" ? ["credits" as const] : []), ...(kind === "vinyl" ? ["record" as const] : []), ...(kind === "now-playing" && resolveMusicLayout(config).showProgress ? ["knob" as const] : [])];
}

/** Texts drawn in the overlay (to decide which Japanese faces it needs). */
function overlayTexts(c: MusicLayoutConfig): string[] {
  return [c.songTitle, c.songArtist, c.songAlbum, c.cardTitle, c.creditLine, c.badge, c.originalTitle, c.seriesName, c.note].map((value) => String(value ?? ""));
}
/** Japanese families the overlay draws: Noto Serif JP for Anime Credit, Noto Sans JP for Japanese text elsewhere. */
export function musicLayoutOverlayFonts(config: MusicLayoutConfig): string[] {
  const c = resolveMusicLayout(config);
  const out: string[] = [];
  if (musicLayoutKind(c) === "anime-credit") out.push("Noto Serif JP");
  if (overlayTexts(c).some((text) => CJK_CHAR.test(text))) out.push("Noto Sans JP");
  return out;
}
function fontFaces(assets: MusicLayoutAssets, families: string[]): string {
  const inter = `@font-face{font-family:Inter;src:url('${esc(assets.font)}') format('woff2');font-weight:100 900;font-display:block}`;
  return inter + families.map((family) => {
    const font = lyricsFont(family);
    if (!font.stem) return "";
    return [400, 700].map((weight) => {
      const file = `${font.stem}-${weight === 700 ? "Bold" : "Regular"}`;
      return `@font-face{font-family:'${font.family}';src:url('${esc(assets.lyricFonts?.[file] ?? `${LYRICS_FONT_URL}/${file}.woff2`)}') format('woff2');font-weight:${weight};font-style:normal;font-display:block}`;
    }).join("");
  }).join("");
}

function logoHtml(c: MusicLayoutConfig, assets: MusicLayoutAssets): string {
  const logos = brandLogos(assets, c.logoType);
  const images = logos.map((logo) => `<img src="${esc(logo.src)}" alt="" style="display:block;min-width:0;max-width:${logos.length === 2 ? "48%" : "100%"};object-fit:contain">`).join("");
  const left = (1080 - c.logoWidth) / 2 + c.logoX;
  return `<div id="ml-logo" style="position:absolute;top:${c.logoTop}px;left:${left}px;width:${c.logoWidth}px;display:flex;gap:4%;align-items:center;justify-content:center">${images}</div>`;
}
const boldHtml = (text: string, bold: (inner: string) => string) => boldRuns(text).map((run) => (run.bold ? bold(esc(run.text)) : esc(run.text))).join("");
const svg = (size: number, fill: string, path: string) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}" aria-hidden="true" style="display:block;flex:none"><path d="${path}"/></svg>`;

/** Each layout's layers. */
function layers(c: MusicLayoutConfig, assets: MusicLayoutAssets): Record<Exclude<MusicLayoutLayer, "all">, string> {
  const kind = musicLayoutKind(c);
  const media = musicLayoutMediaBox(c);
  const box = (b: { left: number; top: number; width: number; height: number }) => `left:${b.left}px;top:${b.top}px;width:${b.width}px;height:${b.height}px`;
  const credit = (style: string) => String(c.creditLine ?? "").trim() ? `<div id="ml-credit" style="${style};font:500 ${c.creditSize}px/1.3 ${SANS};color:${c.creditColor};overflow-wrap:anywhere">${esc(c.creditLine)}</div>` : "";
  const out = { under: "", over: "", credits: "", record: "", knob: "" };

  if (kind === "now-playing") {
    const player = nowPlayingPlayer(c);
    const artist = [c.songArtist, c.showAlbum ? c.songAlbum : ""].map((v) => String(v ?? "").trim()).filter(Boolean).join(" · ");
    const title = musicCardTitle(c);
    out.under = `<div style="position:absolute;inset:0;background:linear-gradient(${rgba("#000000", Math.min(1, c.bgDim * 0.76))},${rgba("#000000", Math.min(1, c.bgDim * 1.14))})"></div>`
      + (c.coverShadow ? `<div style="position:absolute;${box(media)};border-radius:${c.boxRadius}px;background:#000;box-shadow:0 40px 90px rgba(0,0,0,.67)"></div>` : "")
      + (c.showProgress ? `<div style="position:absolute;${box(player.track)};border-radius:5px;background:${rgba(c.textColor, .25)}"></div><div style="position:absolute;left:${player.track.left}px;top:${player.track.top}px;width:10px;height:10px;border-radius:5px;background:${c.textColor}"></div>` : "");
    const controls = c.showControls ? `<div style="position:absolute;left:0;right:0;top:${player.controlsCenter - player.box.top - 65}px;height:130px;display:flex;justify-content:center;align-items:center;gap:90px">${svg(70, c.textColor, "M6 5h2v14H6zM20 5v14L9 12z")}<span style="width:130px;height:130px;border-radius:50%;background:${c.textColor};display:grid;place-items:center">${svg(64, "#111111", "M7 5h4v14H7zM13 5h4v14h-4z")}</span>${svg(70, c.textColor, "M16 5h2v14h-2zM4 5v14l11-7z")}</div>` : "";
    const total = c.showProgress ? `<div id="ml-total" style="position:absolute;right:0;top:${player.timeTop - player.box.top}px;white-space:pre;font:400 ${Number((player.timeSize * ASS_INTER_EM).toFixed(2))}px/${player.timeSize}px Inter,sans-serif;color:${c.textColor};opacity:.73">{{total}}</div>` : "";
    out.over = logoHtml(c, assets)
      + `<section id="ml-player" style="position:absolute;${box(player.box)};color:${c.textColor}">`
      + `<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:24px"><div style="min-width:0;flex:1"><div id="ml-title" style="font:800 ${c.titleSize}px/1.1 ${SANS};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(title)}</div>`
      + (artist ? `<div style="font:500 ${c.artistSize}px/1.25 ${SANS};opacity:.75;margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(artist)}</div>` : "")
      + `</div>${c.showHeart ? svg(58, c.accentColor, "M12 21s-8-5.3-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.7-8 11-8 11z") : ""}</div>${total}${controls}</section>`
      + credit(`position:absolute;left:60px;right:60px;bottom:${c.creditBottom}px;text-align:center`);
    out.knob = c.showProgress ? `<div id="ml-knob" style="position:absolute;left:0;top:0;width:${player.knobSize}px;height:${player.knobSize}px;border-radius:50%;background:${c.textColor}"></div>` : "";
  }

  if (kind === "big-lyrics") {
    const k = c.pillSize / 34;
    const bars = [18, 34, 24, 30].map((h) => `<i style="display:block;width:${8 * k}px;height:${h * k}px;background:${c.accentColor};border-radius:${3 * k}px"></i>`).join("");
    const label = [musicCardTitle(c), c.songArtist].map((v) => String(v ?? "").trim()).filter(Boolean).join(" — ");
    out.under = `<div style="position:absolute;inset:0;background:${rgba("#000000", c.bgDim)}"></div>`;
    out.over = logoHtml(c, assets)
      + (c.showPill && label ? `<div id="ml-pill" style="position:absolute;left:50%;bottom:${c.pillBottom}px;transform:translateX(-50%);max-width:1000px;display:flex;align-items:center;gap:${20 * k}px;padding:${20 * k}px ${34 * k}px;border-radius:999px;background:rgba(255,255,255,.12);border:2px solid rgba(255,255,255,.2);color:#fff;font:600 ${c.pillSize}px/1.2 ${SANS};white-space:nowrap"><span style="display:flex;gap:${6 * k}px;align-items:flex-end;height:${36 * k}px;flex:none">${bars}</span><span style="overflow:hidden;text-overflow:ellipsis">${esc(label)}</span></div>` : "")
      + credit("position:absolute;left:60px;right:60px;bottom:56px;text-align:center");
  }

  if (kind === "vinyl") {
    const label = vinylLabelBox(c);
    const k = media.width / 780;
    out.under = `<div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 42%,${c.bgColor},${c.bgColor2} 70%)"></div>`
      + `<div style="position:absolute;${box(media)};border-radius:50%;background:#111;box-shadow:0 30px 80px rgba(0,0,0,.8)"></div>`;
    out.record = `<div id="ml-record" style="position:absolute;${box(media)};border-radius:50%;background:repeating-radial-gradient(circle,#111 0 3px,#1c1c1c 3px 6px);box-shadow:inset 0 0 0 ${8 * k}px #000"></div>`;
    const headline = String(c.cardTitle ?? "").trim() ? `<div id="ml-headline" style="position:absolute;left:80px;right:80px;top:${c.headlineTop}px;text-align:center;color:${c.headlineColor};font:800 ${c.headlineSize}px/1.18 ${SANS};overflow-wrap:anywhere">${boldHtml(c.cardTitle, (inner) => `<span style="background:${c.accentColor};color:#111;padding:0 .2em;border-radius:8px;-webkit-box-decoration-break:clone;box-decoration-break:clone">${inner}</span>`)}</div>` : "";
    out.over = logoHtml(c, assets) + headline
      + `<div style="position:absolute;${box(media)};border-radius:50%;background:conic-gradient(from 30deg,rgba(255,255,255,0) 0 20%,rgba(255,255,255,.13) 25%,rgba(255,255,255,0) 30% 70%,rgba(255,255,255,.1) 75%,rgba(255,255,255,0) 80%)"></div>`
      + (c.ringWidth > 0 ? `<div style="position:absolute;${box(label)};border-radius:50%;border:${c.ringWidth}px solid ${c.accentColor}"></div>` : "")
      + `<div style="position:absolute;left:${media.left + media.width / 2 - 14 * k}px;top:${media.top + media.width / 2 - 14 * k}px;width:${28 * k}px;height:${28 * k}px;border-radius:50%;background:${c.bgColor2}"></div>`
      + (c.showTonearm ? `<svg style="position:absolute;left:${media.left + 670 * k}px;top:${media.top - 60 * k}px" width="${220 * k}" height="${560 * k}" viewBox="0 0 220 560" aria-hidden="true"><circle cx="150" cy="60" r="42" fill="#cfcfcf"/><circle cx="150" cy="60" r="16" fill="#777"/><path d="M150 60 L150 380 L70 470" stroke="#d9d9d9" stroke-width="16" fill="none" stroke-linecap="round"/><rect x="40" y="455" width="62" height="40" rx="8" fill="#e6e6e6" transform="rotate(-40 70 475)"/></svg>` : "")
      + `<div id="ml-title" style="position:absolute;left:60px;right:60px;top:${c.titleTop}px;text-align:center;color:${c.textColor}"><div style="font:800 ${c.titleSize}px/1.15 ${SANS};overflow-wrap:anywhere">${esc(c.songTitle)}</div>${String(c.songArtist ?? "").trim() ? `<div style="font:500 ${c.artistSize}px/1.25 ${SANS};opacity:.7;margin-top:4px">${esc(c.songArtist)}</div>` : ""}${credit("margin-top:14px")}</div>`;
  }

  if (kind === "anime-credit") {
    const k = c.seriesSize / 64;
    const title = String(c.originalTitle ?? "").trim() || String(c.songTitle ?? "").trim();
    out.under = `<div style="position:absolute;inset:0;background:${c.bgColor}"></div>`;
    out.credits = (c.showTategaki && title ? `<div id="ml-tategaki" style="position:absolute;right:${c.tategakiRight}px;top:${c.tategakiTop}px;max-height:${1900 - c.tategakiTop}px;writing-mode:vertical-rl;color:${c.textColor};font:700 ${c.tategakiSize}px/1.15 ${SERIF};letter-spacing:${Math.round(c.tategakiSize * .11)}px;white-space:nowrap">${esc(title)}</div>` : "")
      + `<div id="ml-credit-block" style="position:absolute;left:${c.creditX}px;top:${c.creditTop}px;max-width:${Math.max(200, 1080 - c.creditX - 260)}px;color:${c.textColor}">`
      + `<div style="font:600 ${26 * k}px/1.2 Inter,sans-serif;letter-spacing:${10 * k}px;opacity:.6">${esc(THEME_LABELS[c.themeType] ?? THEME_LABELS.opening)}</div>`
      + (String(c.seriesName ?? "").trim() ? `<div style="font:700 ${c.seriesSize}px/1.2 ${SERIF};margin-top:${22 * k}px;overflow-wrap:anywhere">${esc(c.seriesName)}</div>` : "")
      + `<div style="width:${90 * k}px;height:${Math.max(2, 4 * k)}px;background:${c.accentColor};margin:${34 * k}px 0"></div>`
      + (String(c.songArtist ?? "").trim() ? `<div style="font:400 ${34 * k}px/1.7 ${SERIF};opacity:.9">歌　${esc(c.songArtist)}</div>` : "")
      + credit(`margin-top:${18 * k}px;opacity:1`) + `</div>`;
    out.over = logoHtml(c, assets) + (c.showDivider ? `<div style="position:absolute;left:90px;right:90px;top:${c.logoTop + 100}px;height:2px;background:rgba(255,255,255,.15)"></div>` : "");
  }

  if (kind === "lyric-meaning") {
    const headline = lyricMeaningHeadline(c);
    const footer = c.footerType === "none" ? "" : assets.socialFooter ? `<img src="${esc(assets.socialFooter)}" alt="" style="display:block;max-width:${c.footerWidth}px;max-height:60px;object-fit:contain">` : brandSocialFooterHtml(assets.brand, { fontSize: "24px", color: "#111111" });
    out.under = `<div style="position:absolute;inset:0;background:${c.bgColor}"></div>`;
    out.over = logoHtml(c, assets)
      + `<header id="ml-header" style="position:absolute;left:70px;right:70px;top:${c.headerTop}px">${c.showBadge && String(c.badge ?? "").trim() ? `<span style="display:inline-block;background:${c.accentColor};color:${c.badgeColor};font:800 34px/1.2 ${SANS};padding:10px 24px;border-radius:999px">${esc(c.badge)}</span>` : ""}`
      + (headline ? `<div style="margin-top:${c.showBadge && String(c.badge ?? "").trim() ? 30 : 0}px;font:400 ${c.headlineSize}px/1.15 ${SANS};color:${c.headlineColor};overflow-wrap:anywhere">${boldHtml(headline, (inner) => `<b style="font-weight:800">${inner}</b>`)}</div>` : "") + `</header>`
      + (String(c.note ?? "").trim() ? `<div id="ml-note" style="position:absolute;left:70px;right:70px;top:${c.noteTop}px;font:400 ${c.noteSize}px/1.45 ${SANS};color:${c.noteColor};overflow-wrap:anywhere;white-space:pre-line">${esc(c.note)}</div>` : "")
      + credit(`position:absolute;left:70px;right:70px;bottom:${c.footerBottom + (footer ? 74 : 0)}px;text-align:center`)
      + (footer ? `<div id="ml-footer" style="position:absolute;left:0;right:0;bottom:${c.footerBottom}px;display:flex;justify-content:center">${footer}</div>` : "");
  }
  return out;
}

/**
 * The overlay document. `part` shows one layer (the others stay in the layout, hidden) or all of
 * them; `duration` fills Now Playing's total time; `sample` draws an image in the clip's place
 * (template thumbnails).
 */
export function renderMusicLayoutHtml(config: MusicLayoutConfig, part: MusicLayoutLayer, assets: MusicLayoutAssets, options: { duration?: number; sample?: string } = {}): string {
  const c = resolveMusicLayout(config);
  const issue = validateMusicLayout(c);
  if (issue) throw new Error(issue);
  const l = layers(c, assets);
  const media = musicLayoutMediaBox(c);
  const kind = musicLayoutKind(c);
  const sampleBox = kind === "vinyl" ? vinylLabelBox(c) : media;
  const sample = options.sample && part === "all"
    ? `<img src="${esc(options.sample)}" alt="" style="position:absolute;left:${sampleBox.left}px;top:${sampleBox.top}px;width:${sampleBox.width}px;height:${sampleBox.height}px;object-fit:cover;border-radius:${kind === "vinyl" ? "50%" : `${c.boxRadius ?? 0}px`}">` : "";
  const total = clockTime(options.duration ?? c.mediaDuration);
  const layer = (name: keyof typeof l) => `<div class="ml-layer" data-part="${name}"${part !== "all" && part !== name ? ' style="visibility:hidden"' : ""}>${name === "over" ? l.over.replace("{{total}}", total) : l[name]}</div>`;
  // Vinyl's record sits under the label; the sample stands in for both in thumbnails.
  const body = layer("under") + layer("record") + sample + layer("over") + layer("credits") + layer("knob");
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaces(assets, musicLayoutOverlayFonts(c))}*{box-sizing:border-box;margin:0;padding:0}html,body{width:1080px;height:1920px;background:transparent;overflow:hidden}body{position:relative;font-family:${SANS}}.ml-layer{position:absolute;inset:0}</style></head><body>${body}</body></html>`;
}

/** Alpha mask for the clip (white shape on black): rounded corners, or a circle for Vinyl's label. */
export function musicLayoutMaskHtml(width: number, height: number, radius: number | "50%"): string {
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:${width}px;height:${height}px;background:#000;overflow:hidden}</style></head><body><div style="width:${width}px;height:${height}px;background:#fff;border-radius:${typeof radius === "number" ? `${radius}px` : radius}"></div></body></html>`;
}

/** DOM check after fonts and images load (preview and capture): elements must stay on the canvas. */
export function musicLayoutOverflow(doc: Document): string | null {
  const names: Record<string, string> = { "ml-logo": "Logo", "ml-player": "Pemutar", "ml-pill": "Pil lagu", "ml-headline": "Judul atas", "ml-title": "Judul lagu", "ml-tategaki": "Judul vertikal", "ml-credit-block": "Kredit", "ml-header": "Judul", "ml-note": "Catatan", "ml-credit": "Kredit" };
  for (const [id, name] of Object.entries(names)) {
    const el = doc.getElementById(id);
    if (!el || (id === "ml-logo" && !el.children.length)) continue;
    const b = el.getBoundingClientRect();
    if (b.left < -2 || b.top < -2 || b.right > 1082 || b.bottom > 1922) return `${name} keluar dari kanvas. Geser atau perkecil.`;
  }
  return null;
}
