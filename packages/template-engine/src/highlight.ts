/**
 * "Highlight" reels template: white canvas, a centred logo row (the workspace's main and second
 * logo and one optional partner logo), a headline where every line sits on its own box, the clip
 * in a full-width 16:9 frame, and an artist/song label in the frame's top-left corner.
 * Browser-safe: shared by the editor preview, the API validation, the worker and the renderer.
 * All geometry is export pixels (1080 × 1920). The overlay is shown for the whole clip.
 */
import { validReelsBrandUrl } from "./reels-card";
import { dropUnsafeColors } from "./css-safety";
import { brandLogos, brandRenderAssets, brandSocialFooterHtml, type BrandRenderAssets } from "./brand";

export const HIGHLIGHT_ID = "tmpl_mokultur_highlight";
export const HIGHLIGHT_SLUG = "mokultur-highlight";
export const isHighlight = (id: unknown) => id === HIGHLIGHT_ID || id === HIGHLIGHT_SLUG;

export type HighlightGroup = "Logo" | "Judul" | "Video" | "Label" | "Footer";
export interface HighlightField {
  key: string; label: string; group: HighlightGroup;
  type: "number" | "color" | "select" | "checkbox";
  default: string | number | boolean; min?: number; max?: number; step?: number; options?: string[];
  /** Option labels shown in the editor (same order as options). */
  optionLabels?: string[];
}
const number = (key: string, label: string, group: HighlightGroup, value: number, min: number, max: number, step = 1): HighlightField => ({ key, label, group, type: "number", default: value, min, max, step });
const color = (key: string, label: string, group: HighlightGroup, value: string): HighlightField => ({ key, label, group, type: "color", default: value });
const select = (key: string, label: string, group: HighlightGroup, value: string, options: string[], optionLabels?: string[]): HighlightField => ({ key, label, group, type: "select", default: value, options, optionLabels });
const toggle = (key: string, label: string, group: HighlightGroup, value = true): HighlightField => ({ key, label, group, type: "checkbox", default: value });
const align = ["left", "center", "right"];
const alignLabels = ["Kiri", "Tengah", "Kanan"];
const fonts = ["Inter", "Arial", "Georgia"];

export const HIGHLIGHT_FIELDS: HighlightField[] = [
  select("logoType", "Pilihan logo", "Logo", "dual", ["dual", "mokultur", "ngobrolin", "none"], ["Keduanya", "Logo utama", "Logo kedua", "Tanpa logo"]),
  number("logoHeight", "Ukuran logo (px)", "Logo", 64, 24, 240), number("logoGap", "Jarak antarlogo (px)", "Logo", 44, 0, 200),
  number("logoTop", "Jarak atas (px)", "Logo", 120, 0, 1700), number("logoX", "Geser horizontal (px)", "Logo", 0, -500, 500),
  number("logoOpacity", "Opasitas", "Logo", 1, 0, 1, .05),
  select("headlineFont", "Font", "Judul", "Inter", fonts), number("headlineSize", "Ukuran judul (px)", "Judul", 56, 24, 120),
  number("headlineWeight", "Ketebalan", "Judul", 800, 100, 900, 100), color("headlineColor", "Warna teks", "Judul", "#000000"),
  toggle("headlineBox", "Kotak per baris", "Judul"), color("headlineBoxColor", "Warna kotak", "Judul", "#F1FF32"),
  number("headlineBoxPaddingX", "Padding kotak samping (px)", "Judul", 18, 0, 80), number("headlineBoxPaddingY", "Padding kotak atas/bawah (px)", "Judul", 6, 0, 40),
  number("headlineBoxRadius", "Radius kotak (px)", "Judul", 0, 0, 40), number("headlineLineHeight", "Jarak baris", "Judul", 1.5, 1, 2, .05),
  number("headlineLetterSpacing", "Jarak huruf (px)", "Judul", -1, -6, 10, .5), select("headlineAlign", "Perataan", "Judul", "center", align, alignLabels),
  number("headlineWidth", "Lebar maksimal (px)", "Judul", 980, 300, 1080), number("headlineTop", "Jarak atas (px)", "Judul", 232, 0, 1800),
  number("headlineX", "Geser horizontal (px)", "Judul", 0, -540, 540),
  color("canvasBg", "Warna kanvas", "Video", "#FFFFFF"), color("frameBg", "Warna latar bingkai", "Video", "#000000"),
  number("frameTop", "Posisi atas bingkai (px)", "Video", 420, 0, 1800), number("frameHeight", "Tinggi bingkai (px)", "Video", 608, 200, 1920, 2),
  number("frameRadius", "Radius bingkai (px)", "Video", 0, 0, 80),
  number("mediaScale", "Zoom video", "Video", 1, 1, 2, .05), number("mediaOffsetX", "Geser video horizontal (px)", "Video", 0, -1080, 1080),
  number("mediaOffsetY", "Geser video vertikal (px)", "Video", 0, -1920, 1920), number("mediaDuration", "Durasi foto (detik)", "Video", 10, .1, 180, .1),
  select("labelFont", "Font", "Label", "Inter", fonts), number("labelSize", "Ukuran (px)", "Label", 36, 14, 90),
  number("labelWeight", "Ketebalan", "Label", 800, 100, 900, 100), number("labelLineHeight", "Jarak baris", "Label", 1.12, .9, 1.8, .02),
  color("labelColor", "Warna teks", "Label", "#FFFFFF"), color("labelBarColor", "Warna garis", "Label", "#F1FF32"),
  number("labelBarWidth", "Tebal garis (px)", "Label", 8, 2, 30), number("labelGap", "Jarak garis–teks (px)", "Label", 14, 0, 60),
  number("labelX", "Jarak dari kiri video (px)", "Label", 32, 0, 1000), number("labelY", "Jarak dari atas video (px)", "Label", 32, 0, 1800),
  toggle("labelShadow", "Bayangan teks", "Label"),
  select("footerType", "Isi footer", "Footer", "none", ["none", "official-socials", "logo-single"], ["Tanpa footer", "Media sosial resmi", "Logo utama"]),
  number("footerWidth", "Lebar (px)", "Footer", 330, 60, 800), number("footerBottom", "Jarak bawah (px)", "Footer", 140, 0, 1700),
  number("footerOpacity", "Opasitas", "Footer", 1, 0, 1, .05),
];

/** Per-output text; the design keys above (plus partnerLogoUrl) can be saved as the template default. */
export const HIGHLIGHT_TEXT_LIMITS = { headline: 400, labelLine1: 80, labelLine2: 80 } as const;

export const HIGHLIGHT_DEFAULTS = {
  ...Object.fromEntries(HIGHLIGHT_FIELDS.map(f => [f.key, f.default])),
  width: 1080, height: 1920, aspectRatio: "9:16", layoutStyle: HIGHLIGHT_SLUG,
  headline: "", labelLine1: "", labelLine2: "",
  /** Uploaded branding image (`/api/storage/branding/...`), shown after the brand logos. */
  partnerLogoUrl: "",
};
export type HighlightConfig = Record<string, any>;
const mergeHighlight = (config: HighlightConfig = {}): HighlightConfig => ({ ...HIGHLIGHT_DEFAULTS, ...config });
/** As mergeHighlight, without colours the HTML could not take (validateHighlight reports those). */
export const resolveHighlight = (config: HighlightConfig = {}): HighlightConfig => mergeHighlight(dropUnsafeColors(config));

/** Frame height used by both ffmpeg and the overlay (even, for yuv420p). */
export const highlightFrameHeight = (c: HighlightConfig) => Math.round(Number(c.frameHeight) / 2) * 2;
export function highlightHeadlineLeft(c: HighlightConfig): number {
  return (1080 - c.headlineWidth) / 2 + c.headlineX;
}

export function validateHighlight(input: unknown, duration?: number): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Konfigurasi template highlight tidak valid.";
  const c = mergeHighlight(input as HighlightConfig);
  for (const f of HIGHLIGHT_FIELDS) {
    const v = c[f.key];
    if (f.type === "number" && (typeof v !== "number" || !Number.isFinite(v) || v < f.min! || v > f.max!)) return `${f.label}: nilai harus ${f.min}–${f.max}.`;
    if (f.type === "color" && (typeof v !== "string" || !/^#[\da-f]{6}$/i.test(v))) return `${f.label}: gunakan warna hex enam digit.`;
    if (f.type === "select" && !f.options!.includes(v)) return `${f.label}: pilihan tidak valid.`;
    if (f.type === "checkbox" && typeof v !== "boolean") return `${f.label}: nilai tidak valid.`;
  }
  for (const [key, max] of Object.entries(HIGHLIGHT_TEXT_LIMITS)) {
    if (typeof c[key] !== "string" || c[key].length > max) return `${key === "headline" ? "Judul" : "Label"}: teks maksimal ${max} karakter.`;
  }
  if (!validReelsBrandUrl(c.partnerLogoUrl)) return "Logo partner harus gambar yang diunggah ke Mokusocial.";
  if (c.width !== 1080 || c.height !== 1920 || c.aspectRatio !== "9:16" || c.layoutStyle !== HIGHLIGHT_SLUG) return "Template Highlight menggunakan ukuran tetap 1080 × 1920 (9:16).";
  if (c.frameTop + highlightFrameHeight(c) > 1920) return "Bingkai video keluar dari kanvas. Kurangi tinggi atau posisi atas bingkai.";
  const left = highlightHeadlineLeft(c);
  if (left < 0 || left + c.headlineWidth > 1080) return "Judul keluar dari kanvas. Kurangi lebar atau geseran horizontal judul.";
  if (c.labelY >= highlightFrameHeight(c) - 20 || c.labelX >= 1080 - 80) return "Label berada di luar bingkai video. Kurangi jarak label.";
  if (duration !== undefined && !(duration > 0)) return "Durasi media tidak valid.";
  return null;
}

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));

/** Headline as inline HTML: escaped, `**bold**`, one `<br>` per typed line (blank lines collapse). */
export function highlightHeadlineHtml(headline: string, boldWeight = 900): string {
  const text = String(headline ?? "").replace(/\r\n?/g, "\n").split("\n").map(line => line.trim()).filter(Boolean).join("\n");
  return esc(text).replace(/\*\*([\s\S]+?)\*\*/g, `<strong style="font-weight:${boldWeight}">$1</strong>`).replace(/\n/g, "<br>");
}

/** The workspace brand's logos and footer (brandRenderAssets), plus a pre-resolved partner logo. */
export type HighlightAssets = BrandRenderAssets;
/** No brand: no brand logos or social footer. Pass brandRenderAssets(workspaceBrand) to draw them. */
export const HIGHLIGHT_ASSETS: HighlightAssets = brandRenderAssets();

/**
 * Transparent overlay shared by the iframe preview and the server capture; no scripts.
 * Each headline line gets its own box from one inline span with `box-decoration-break: clone`.
 */
export function renderHighlightHtml(config: HighlightConfig, assets: HighlightAssets = HIGHLIGHT_ASSETS): string {
  const c = resolveHighlight(config);
  const issue = validateHighlight(c);
  if (issue) throw new Error(issue);
  const frameH = highlightFrameHeight(c);
  const img = (src: string, alt: string) => `<img src="${esc(src)}" alt="${alt}" style="display:block;height:${c.logoHeight}px;width:auto;max-width:none;object-fit:contain">`;
  const partner = assets.partner || c.partnerLogoUrl;
  const logoImages = [
    ...brandLogos(assets, c.logoType).map((logo) => img(logo.src, esc(logo.alt))),
    partner ? img(partner, "Logo partner") : "",
  ].join("");
  const logos = `<div id="hl-logos" style="position:absolute;top:${c.logoTop}px;left:${c.logoX}px;width:1080px;display:flex;flex-wrap:nowrap;justify-content:center;align-items:center;gap:${c.logoGap}px;opacity:${c.logoOpacity}">${logoImages}</div>`;

  const headlineText = highlightHeadlineHtml(c.headline, Math.min(900, c.headlineWeight + 200));
  const box = c.headlineBox ? `background:${c.headlineBoxColor};padding:${c.headlineBoxPaddingY}px ${c.headlineBoxPaddingX}px;border-radius:${c.headlineBoxRadius}px;-webkit-box-decoration-break:clone;box-decoration-break:clone;` : "";
  const headline = headlineText ? `<div id="hl-headline" style="position:absolute;top:${c.headlineTop}px;left:${highlightHeadlineLeft(c)}px;width:${c.headlineWidth}px;text-align:${c.headlineAlign};font:${c.headlineWeight} ${c.headlineSize}px/${c.headlineLineHeight} '${c.headlineFont}',sans-serif;letter-spacing:${c.headlineLetterSpacing}px;color:${c.headlineColor};overflow-wrap:anywhere"><span id="hl-headline-text" style="${box}">${headlineText}</span></div>` : "";

  const lines = [c.labelLine1, c.labelLine2].map((v: string) => String(v ?? "").trim()).filter(Boolean);
  const shadow = c.labelShadow ? "text-shadow:0 2px 6px rgba(0,0,0,.55),0 0 2px rgba(0,0,0,.4);" : "";
  const label = lines.length ? `<div id="hl-label" style="position:absolute;left:${c.labelX}px;top:${c.frameTop + c.labelY}px;max-width:${1080 - c.labelX - 24}px;display:flex;align-items:stretch;gap:${c.labelGap}px">
    <div style="flex:0 0 ${c.labelBarWidth}px;background:${c.labelBarColor}"></div>
    <div style="min-width:0;font:${c.labelWeight} ${c.labelSize}px/${c.labelLineHeight} '${c.labelFont}',sans-serif;color:${c.labelColor};${shadow}overflow-wrap:anywhere">${lines.map(esc).join("<br>")}</div>
  </div>` : "";

  // Rounded frame corners: paint the canvas colour outside the rounded rectangle.
  const mask = c.frameRadius > 0 ? `<div id="hl-frame-mask" style="position:absolute;left:0;top:${c.frameTop}px;width:1080px;height:${frameH}px;border-radius:${c.frameRadius}px;box-shadow:0 0 0 ${c.frameRadius * 2}px ${c.canvasBg}"></div>` : "";
  const footerImage = c.footerType === "logo-single" ? assets.primaryLogo : assets.socialFooter;
  const footerInner = c.footerType === "none" ? "" : footerImage ? `<img src="${esc(footerImage)}" alt="" style="display:block;width:100%;max-height:120px;object-fit:contain">`
    : c.footerType === "official-socials" ? brandSocialFooterHtml(assets.brand, { fontSize: "20px", color: c.headlineColor }) : "";
  const footer = footerInner ? `<div id="hl-footer" style="position:absolute;left:${(1080 - c.footerWidth) / 2}px;bottom:${c.footerBottom}px;width:${c.footerWidth}px;opacity:${c.footerOpacity}">${footerInner}</div>` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><style>@font-face{font-family:Inter;src:url('${esc(assets.font)}') format('woff2');font-weight:100 900;font-display:block}*{box-sizing:border-box}html,body{margin:0;width:1080px;height:1920px;background:transparent;overflow:hidden}body{position:relative}</style></head><body data-frame-top="${c.frameTop}" data-frame-height="${frameH}">${mask}${logos}${headline}${label}${footer}</body></html>`;
}

/**
 * DOM measurement used in both preview and capture after fonts and images load. Self-contained:
 * the renderer evaluates its source text inside the capture page.
 */
export function highlightOverflow(doc: Document): string | null {
  const frameTop = Number(doc.body.dataset.frameTop), frameBottom = frameTop + Number(doc.body.dataset.frameHeight);
  const union = (rects: DOMRect[]) => rects.length ? rects.reduce((a, r) => ({ left: Math.min(a.left, r.left), top: Math.min(a.top, r.top), right: Math.max(a.right, r.right), bottom: Math.max(a.bottom, r.bottom) }), { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }) : null;
  const logoEl = doc.getElementById("hl-logos");
  const logos = logoEl ? union(Array.from(logoEl.children).map(el => el.getBoundingClientRect())) : null;
  if (logos && (logos.left < -1 || logos.right > 1081 || logos.top < 0 || logos.bottom > 1920)) return "Logo keluar dari kanvas. Kurangi tinggi logo, jarak antarlogo, atau geseran.";
  const text = doc.getElementById("hl-headline-text");
  const headline = text ? union(Array.from(text.getClientRects())) : null;
  if (headline) {
    if (headline.left < -1 || headline.right > 1081 || headline.top < 0 || headline.bottom > 1920) return "Judul keluar dari kanvas. Kurangi teks, ukuran font, atau geser judul.";
    if (headline.top < frameBottom && headline.bottom > frameTop) return "Judul menabrak video. Kurangi teks atau ukuran font, atau geser judul/bingkai.";
    if (logos && headline.top < logos.bottom && headline.bottom > logos.top) return "Judul menabrak logo. Geser judul atau logo.";
  }
  const label = doc.getElementById("hl-label");
  if (label) {
    const b = label.getBoundingClientRect();
    if (b.right > 1081 || b.bottom > frameBottom) return "Label terlalu besar untuk bingkai video. Persingkat teks atau kecilkan ukurannya.";
  }
  return null;
}

/**
 * ffmpeg graph: canvas colour → media scaled to cover the frame (zoom + offset, clipped to the
 * frame) → overlay PNG (logos, headline, label). Ends in [out] so auto subtitles can append.
 */
export function highlightVideoFilter(config: HighlightConfig, duration: number): string {
  const c = resolveHighlight(config);
  const issue = validateHighlight(c, duration);
  if (issue) throw new Error(issue);
  const frameH = highlightFrameHeight(c);
  const sizeW = Math.round(1080 * c.mediaScale / 2) * 2, sizeH = Math.round(frameH * c.mediaScale / 2) * 2;
  return [
    `[0:v]setpts=PTS-STARTPTS,setsar=1,fps=30,scale=${sizeW}:${sizeH}:force_original_aspect_ratio=increase:force_divisible_by=2:flags=lanczos[fg]`,
    `color=c=${c.frameBg.replace("#", "0x")}:s=1080x${frameH}:r=30:d=${duration}[fb]`,
    `[fb][fg]overlay=x=(W-w)/2+${Math.round(c.mediaOffsetX)}:y=(H-h)/2+${Math.round(c.mediaOffsetY)}:shortest=1[framed]`,
    `color=c=${c.canvasBg.replace("#", "0x")}:s=1080x1920:r=30:d=${duration}[bg]`,
    `[bg][framed]overlay=0:${Math.round(c.frameTop)}:shortest=1[media]`,
    `[media][1:v]overlay=0:0:eof_action=repeat[out]`,
  ].join(";");
}
