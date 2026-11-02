import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { PLUS_JAKARTA_SANS_FONT_FACE } from "./fonts/plus-jakarta-sans";
import { EMPTY_BRAND, brandLogos, type WorkspaceBrand } from "./brand";
import { reelBoxFilter } from "./layers";

/**
 * Kutipan + Gambar as a reel (Bagas, 2 Nov 2026): the Kutipan page at 9:16 with one page only.
 * White page, the workspace logo on top, the quote between curly marks (normal weight, **phrases**
 * extra bold; "Tanda kutip" turns the marks off), the video in a frame where Kutipan has its
 * picture, then the caption and the credit. Plus Jakarta Sans throughout.
 *
 * The video box has a fixed place (config.mediaTop / mediaHeight, export px) so the editor
 * preview and the render put the video in the same spot; the quote sits just above it and shrinks
 * to fit, the caption below it. Text stays between y 200 and y 1520 (clear of the Reels caption).
 *
 * Rendering (apps/video-renderer/src/clean-reel.ts): "under" is the page colour, "over" everything
 * else on a transparent page (the frame around the video included); the video goes between them in
 * its box, rounded by a mask (reelBoxFilter). "all" draws the whole page for galleries.
 */
export const CLEAN_REELS_ID = "tmpl_mokultur_kutipan_reels";
export const CLEAN_REELS_SLUG = "mokultur-kutipan-reels";
export const isCleanReel = (idOrSlug: unknown): boolean => idOrSlug === CLEAN_REELS_ID || idOrSlug === CLEAN_REELS_SLUG;

const W = 1080;
const H = 1920;
const SIDE = 86;
/** The text never runs below this line (the Reels caption covers the bottom). */
const TEXT_BOTTOM = 1520;

export const CLEAN_REEL_LIMITS = {
  mediaTop: { min: 420, max: 1100 },
  mediaHeight: { min: 300, max: 1000 },
  mediaRadius: { min: 0, max: 100 },
  mediaBorder: { min: 0, max: 20 },
  headlineSize: { min: 36, max: 96 },
  logoScale: { min: 0.4, max: 1.8 },
} as const;

/** A new Kutipan reel: a 16:9 video box under the quote, the corners and frame of Kutipan's picture. */
export const CLEAN_REEL_DEFAULTS = {
  layoutStyle: CLEAN_REELS_SLUG,
  variantId: "classic",
  aspectRatio: "9:16",
  backgroundColor: "#FFFFFF",
  logoVariant: "mokultur",
  logoScale: 1,
  logoPosition: "center",
  quoteMarks: true,
  headlineSize: 64,
  mediaTop: 860,
  mediaHeight: 512,
  mediaRadius: 20,
  mediaBorder: 0,
  mediaFit: "cover",
  mediaFocusX: 50,
  mediaFocusY: 50,
} as const;

const hex = (value: unknown, fallback: string) => (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback);
const num = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value);
  return value === undefined || value === null || value === "" || !Number.isFinite(n) ? fallback : Math.max(min, Math.min(max, n));
};
const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);

/** A reel's config with every design key resolved (the renderer's input). */
export function resolveCleanReel(config: Record<string, any>): Record<string, any> {
  const c: Record<string, any> = { ...CLEAN_REEL_DEFAULTS, ...config };
  return {
    ...c,
    layoutStyle: CLEAN_REELS_SLUG,
    backgroundColor: hex(c.backgroundColor, CLEAN_REEL_DEFAULTS.backgroundColor),
    logoVariant: ["mokultur", "ngobrolin", "dual", "none"].includes(c.logoVariant) ? c.logoVariant : "mokultur",
    logoScale: num(c.logoScale, CLEAN_REEL_LIMITS.logoScale.min, CLEAN_REEL_LIMITS.logoScale.max, 1),
    logoPosition: ["left", "center", "right"].includes(c.logoPosition) ? c.logoPosition : "center",
    quoteMarks: c.quoteMarks !== false,
    headlineSize: num(c.headlineSize, CLEAN_REEL_LIMITS.headlineSize.min, CLEAN_REEL_LIMITS.headlineSize.max, 64),
    mediaTop: num(c.mediaTop, CLEAN_REEL_LIMITS.mediaTop.min, CLEAN_REEL_LIMITS.mediaTop.max, 860),
    mediaHeight: num(c.mediaHeight, CLEAN_REEL_LIMITS.mediaHeight.min, CLEAN_REEL_LIMITS.mediaHeight.max, 512),
    mediaRadius: num(c.mediaRadius, CLEAN_REEL_LIMITS.mediaRadius.min, CLEAN_REEL_LIMITS.mediaRadius.max, 20),
    mediaBorder: num(c.mediaBorder, CLEAN_REEL_LIMITS.mediaBorder.min, CLEAN_REEL_LIMITS.mediaBorder.max, 0),
    mediaFit: c.mediaFit === "contain" ? "contain" : "cover",
    mediaFocusX: num(c.mediaFocusX, 0, 100, 50),
    mediaFocusY: num(c.mediaFocusY, 0, 100, 50),
  };
}

/** Indonesian reason the config cannot be saved or rendered, or null. */
export function validateCleanReel(config: Record<string, any>): string | null {
  const range = (key: keyof typeof CLEAN_REEL_LIMITS, label: string) => {
    const value = config[key];
    if (value === undefined || value === null || value === "") return null;
    const n = Number(value);
    const { min, max } = CLEAN_REEL_LIMITS[key];
    return Number.isFinite(n) && n >= min && n <= max ? null : `${label} harus ${min}–${max}.`;
  };
  for (const [key, label] of [["mediaTop", "Posisi video"], ["mediaHeight", "Tinggi video"], ["mediaRadius", "Sudut video"], ["mediaBorder", "Garis bingkai"], ["headlineSize", "Ukuran kutipan"], ["logoScale", "Ukuran logo"]] as const) {
    const issue = range(key, label);
    if (issue) return issue;
  }
  if (config.backgroundColor !== undefined && !/^#[0-9a-f]{6}$/i.test(String(config.backgroundColor))) return "Warna halaman harus kode hex, mis. #FFFFFF.";
  if (config.logoVariant !== undefined && !["mokultur", "ngobrolin", "dual", "none"].includes(config.logoVariant)) return "Pilihan logo tidak dikenal.";
  if (config.quoteMarks !== undefined && typeof config.quoteMarks !== "boolean") return "Tanda kutip harus aktif atau mati.";
  if (Number(config.mediaTop ?? CLEAN_REEL_DEFAULTS.mediaTop) + Number(config.mediaHeight ?? CLEAN_REEL_DEFAULTS.mediaHeight) > TEXT_BOTTOM + 120) return "Video terlalu bawah: kurangi posisi atau tinggi video.";
  return null;
}

/** Where the video goes (export px, even sizes for ffmpeg), its corners, focus and fit. */
export function cleanReelVideoBox(config: Record<string, any>): { x: number; y: number; w: number; h: number; radius: number; fx: number; fy: number; fit: "cover" | "contain" } {
  const c = resolveCleanReel(config);
  const h = even(Math.min(c.mediaHeight, H - c.mediaTop - 40));
  return { x: SIDE, y: Math.round(c.mediaTop), w: even(W - SIDE * 2), h, radius: Math.round(Math.min(c.mediaRadius, h / 2)), fx: c.mediaFocusX, fy: c.mediaFocusY, fit: c.mediaFit };
}

/** ffmpeg graph: 0 the media, 1 the under layer, 2 the over layer, 3 the rounded mask (with corners). */
export function cleanReelFilter(config: Record<string, any>): { graph: string; mask: boolean } {
  return reelBoxFilter(cleanReelVideoBox(config));
}

export interface CleanReelRenderInput {
  config: Record<string, any>;
  /** "under": the page colour; "over": the rest on a transparent page; "all": the whole page (galleries). */
  part?: "under" | "over" | "all";
  /** "all" only: a still for the video box (a gallery's sample picture). */
  posterUrl?: string;
  logoUrl?: string;
  logoAltUrl?: string;
  brand?: WorkspaceBrand;
}

// Export px on the 1080-wide canvas; the document scales with its width (cqw).
const u = (px: number) => `${+(px / 10.8).toFixed(4)}cqw`;
const t = (px: number) => `calc(var(--k, 1) * ${+(px / 10.8).toFixed(4)}cqw)`;

export function renderCleanReelHtml(input: CleanReelRenderInput): string {
  const c = resolveCleanReel(input.config || {});
  const part = input.part || "all";
  const brand = input.brand || EMPTY_BRAND;
  const box = cleanReelVideoBox(c);
  const headline = String(c.headline || "").trim();
  const caption = String(c.subtitle || "").trim();
  const source = String(c.source || "").trim();
  const badge = String(c.category || "").trim();
  const highlight = /^#[0-9a-f]{6}$/i.test(String(brand.highlight || "")) ? brand.highlight : "#F1FF32";
  const logos = c.logoVariant === "none" ? "" : brandLogos({ brand, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, c.logoVariant)
    .map((logo) => `<img src="${esc(logo.src)}" alt="${esc(logo.alt)}">`).join("");
  const logoHeight = Math.round(64 * c.logoScale);
  const logoTop = 200;
  const quoteTop = logos ? logoTop + logoHeight + 56 : logoTop;
  const quoteBottom = Math.max(quoteTop + 120, box.y - 44);
  const quoted = !headline ? "" : c.quoteMarks === false || /^[“"«]/.test(headline)
    ? formatEditorialText(headline)
    : `<span class="mark">“</span>${formatEditorialText(headline)}<span class="mark mark--close">”</span>`;
  const frameColor = "#141414";
  const page = part === "over" ? "transparent" : c.backgroundColor;
  // The video box: its frame in "over", a still or a grey fill in "all", nothing in "under".
  const boxStyle = `left:${u(box.x)};top:${u(box.y)};width:${u(box.w)};height:${u(box.h)};border-radius:${u(box.radius)}`;
  const videoBox = part === "under" ? "" : part === "over"
    ? (c.mediaBorder > 0 ? `<div class="vbox" style="${boxStyle};box-shadow:inset 0 0 0 ${u(c.mediaBorder)} ${frameColor}"></div>` : "")
    : `<div class="vbox vbox--still" style="${boxStyle}${c.mediaBorder > 0 ? `;box-shadow:inset 0 0 0 ${u(c.mediaBorder)} ${frameColor}` : ""}">${input.posterUrl ? `<img src="${esc(input.posterUrl)}" alt="" style="object-fit:${box.fit};object-position:${box.fx}% ${box.fy}%">` : ""}</div>`;
  const content = part === "under" ? "" : `
    ${logos ? `<div class="logos" style="top:${u(logoTop)};height:${u(logoHeight)};justify-content:${c.logoPosition === "left" ? "flex-start" : c.logoPosition === "right" ? "flex-end" : "center"}">${logos}</div>` : ""}
    <div class="fitbox quote-box" style="top:${u(quoteTop)};height:${u(quoteBottom - quoteTop)};justify-content:flex-end">
      ${badge ? `<p class="tag-row"><span class="tag">${esc(badge)}</span></p>` : ""}
      ${quoted ? `<p class="quote headline" style="font-size:${t(c.headlineSize)}">${quoted}</p>` : ""}
    </div>
    ${videoBox}
    <div class="fitbox caption-box" style="top:${u(box.y + box.h + 32)};height:${u(Math.max(80, TEXT_BOTTOM - (box.y + box.h + 32)))}">
      ${caption ? `<p class="caption">${esc(caption)}</p>` : ""}
      ${source ? `<p class="credit">${esc(source)}</p>` : ""}
    </div>`;
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${PLUS_JAKARTA_SANS_FONT_FACE}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent}body{container-type:inline-size;font-family:'Plus Jakarta Sans',Inter,Arial,sans-serif;color:#141414}
  main{position:relative;width:100%;aspect-ratio:${W}/${H};overflow:hidden}
  p{margin:0}
  .logos{position:absolute;left:${u(SIDE)};right:${u(SIDE)};display:flex;align-items:center;gap:${u(24)}}
  .logos img{height:100%;width:auto;max-width:${u(360)};object-fit:contain}
  .fitbox{position:absolute;left:${u(SIDE)};right:${u(SIDE)};display:flex;flex-direction:column;overflow:hidden}
  .tag-row{margin-bottom:${u(24)}}
  .tag{display:inline-block;padding:${u(8)} ${u(18)};background:${highlight};font-size:${u(24)};line-height:1.2;font-weight:800;letter-spacing:.1em;text-transform:uppercase}
  .quote{line-height:1.2;font-weight:400;letter-spacing:-.025em;overflow-wrap:anywhere}
  .quote strong,.quote b{font-weight:800}.quote em{font-style:italic}
  .mark{font-weight:400}.mark--close{font-size:.62em;vertical-align:.55em;margin-left:.04em}
  .vbox{position:absolute;overflow:hidden}
  .vbox--still{background:#E9E7E1}.vbox--still img{position:absolute;inset:0;width:100%;height:100%}
  .caption{font-size:${t(32)};line-height:1.35;font-weight:500;color:#5E5D55;white-space:pre-line;overflow-wrap:anywhere}
  .credit{margin-top:${t(12)};font-size:${u(24)};line-height:1.3;font-weight:500;color:#8A887F}
  </style></head><body><main data-design="clean-reel" style="background:${page}">${content}</main>
  <script>(async()=>{try{await document.fonts.ready;const boxes=[...document.querySelectorAll('.fitbox')];const over=()=>boxes.some(b=>b.scrollHeight>b.clientHeight+1);let k=1;document.documentElement.style.removeProperty('--k');while(over()&&k>0.45){k=Math.round((k-0.03)*100)/100;document.documentElement.style.setProperty('--k',k);}}finally{document.body.dataset.layoutReady='true';}})();</script></body></html>`;
}
