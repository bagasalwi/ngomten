/** Browser-safe compositions shared by image capture, Reels overlays and editors. */
export type EditorialDesign = "classic" | "spotlight" | "pop-culture-spotlight" | "culture-collage";
export const IMAGE_DESIGNS = [
  { id: "tmpl_mokultur_white_images", name: "Mokultur Classic White", design: "classic" },
  { id: "tmpl_mokultur_spotlight_images", name: "Pop Culture Spotlight", design: "spotlight" },
] as const;
export const POP_CULTURE_REELS = [
  { id: "pop-culture-spotlight", name: "Pop Culture Spotlight", desc: "Video besar, panel editorial gelap, dan foto inset lingkaran." },
  { id: "culture-collage", name: "Culture Collage", desc: "Kanvas kuning, bingkai media bertumpuk, dan strip judul hitam." },
] as const;
export function isPopCultureReel(value: string): value is "pop-culture-spotlight" | "culture-collage" {
  return value === "pop-culture-spotlight" || value === "culture-collage";
}
export function editorialOutputDefaults(slug?: string): Record<string, unknown> {
  if (slug && isPopCultureReel(slug)) return { layoutStyle: slug, width: 1080, height: 1920, aspectRatio: "9:16", variantId: "classic", category: "Pop culture" };
  if (slug === "mokultur-white-images" || slug === "mokultur-spotlight-images") return { width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "carousel", variantId: "classic" };
  return {};
}
export function imageDesignForTemplate(id?: string): "classic" | "spotlight" | undefined {
  return IMAGE_DESIGNS.find(d => d.id === id)?.design;
}
export function resolveEditorialAsset<T extends { id: string; type: string; storageKey: string }>(reference: string | undefined, owned: T[]): T | undefined {
  if (!reference) return undefined;
  const asset = owned.find(a => a.id === reference || `/api/storage/${a.storageKey}` === reference);
  if (!asset || asset.type !== "image") throw new Error("Gambar tidak ditemukan dalam aset konten ini. Pilih ulang gambar.");
  return asset;
}
export interface EditorialRect { x: number; y: number; width: number; height: number }
const rect = (x: number, y: number, width: number, height: number): EditorialRect => ({ x, y, width, height });
export function getEditorialLayout(design: EditorialDesign, inset = false) {
  const reel = isPopCultureReel(design);
  const collage = design === "culture-collage";
  const white = design === "classic";
  return {
    width: 1080, height: reel ? 1920 : 1350,
    background: white ? "#ffffff" : collage ? "#F1FF32" : "#1a1a24",
    foreground: white || collage ? "#000000" : "#faf4e3",
    media: white ? rect(49, 533, 982, 700) : collage ? rect(64, 330, 880, inset ? 850 : 960) : rect(0, 0, 1080, reel ? 1120 : 865),
    headline: white ? rect(50, 207, 980, 298) : collage ? rect(64, 1340, 880, 290) : reel ? rect(72, 1295, 890, 315) : rect(96, 1000, 920, 215),
    logo: white ? rect(50, 62, 104, 38) : collage ? rect(64, 155, 170, 65) : rect(reel ? 72 : 96, reel ? 1170 : 915, 180, 58),
    badge: white ? rect(50, 143, 980, 36) : collage ? rect(540, 234, 404, 48) : rect(310, reel ? 1190 : 930, 640, 32),
    source: white ? rect(50, 1240, 980, 25) : rect(reel ? 72 : 66, reel ? 1645 : 1250, 890, 50),
    inset: collage ? rect(620, 980, 360, 320) : rect(70, reel ? 650 : 365, 390, 390),
    footer: rect(325, white ? 1280 : 1740, 430, 34),
  };
}
export function editorialVideoFilter(design: "pop-culture-spotlight" | "culture-collage", inset: boolean, cropX = 50, cropY = 50): string {
  const l = getEditorialLayout(design, inset);
  const m = l.media;
  const fraction = (n: number) => Number.isFinite(Number(n)) ? Math.min(100, Math.max(0, Number(n))) / 100 : 0.5;
  return [
    `color=c=0x${l.background.slice(1)}:s=1080x1920:r=30[bg]`,
    `[0:v]scale=${m.width}:${m.height}:force_original_aspect_ratio=increase,crop=${m.width}:${m.height}:(iw-ow)*${fraction(cropX)}:(ih-oh)*${fraction(cropY)}[scaled]`,
    `[bg][scaled]overlay=${m.x}:${m.y}:shortest=1[comp]`,
    `[comp][1:v]overlay=0:0[out]`,
  ].join(";");
}
export function escapeEditorialText(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
export function formatEditorialText(value: unknown): string {
  return escapeEditorialText(value).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*]+)\*/g, "<em>$1</em>");
}
export interface EditorialInput {
  design: EditorialDesign;
  headline?: string; category?: string; source?: string;
  imageUrl?: string; secondaryImageUrl?: string; videoUrl?: string;
  logoUrl?: string; footerUrl?: string;
  cropX?: number; cropY?: number; secondaryCropX?: number; secondaryCropY?: number;
  /** Transparent primary media window for FFmpeg compositing. */
  overlay?: boolean;
}
export function renderEditorialHtml(input: EditorialInput): string {
  const l = getEditorialLayout(input.design, Boolean(input.secondaryImageUrl));
  const white = input.design === "classic";
  const collage = input.design === "culture-collage";
  const reel = isPopCultureReel(input.design);
  const pos = (r: EditorialRect) => `left:${r.x / 10.8}%;top:${r.y / l.height * 100}%;width:${r.width / 10.8}%;height:${r.height / l.height * 100}%`;
  const esc = escapeEditorialText;
  const crop = (n?: number) => Number.isFinite(Number(n)) ? Math.min(100, Math.max(0, Number(n))) : 50;
  const image = input.videoUrl
    ? `<video src="${esc(input.videoUrl)}" controls playsinline loop></video>`
    : input.imageUrl ? `<img src="${esc(input.imageUrl)}" alt="Visual berita">` : input.overlay ? "" : '<span class="missing">Pilih gambar atau video</span>';
  const headline = input.headline || "Judul berita";
  // Conservative text fitting is deterministic in both preview and export.
  const base = white ? 68 : collage ? 66 : reel ? 66 : 59;
  const size = Math.max(34, Math.min(base, base * Math.sqrt((white ? 155 : reel ? 135 : 120) / Math.max(1, headline.length))));
  const badges = (input.category || (white ? "Kultur" : "Pop culture")).split(",").filter(Boolean).slice(0, 2).map(s => `<span>${esc(s.trim())}</span>`).join("");
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{font-family:Arial,Helvetica,sans-serif;container-type:inline-size}main{position:relative;width:100%;aspect-ratio:1080/${l.height};color:${l.foreground};background:${input.overlay ? "transparent" : l.background}}
  .box{position:absolute}.media{overflow:hidden;display:flex;align-items:center;justify-content:center;${white ? 'border:0.18cqw solid #000;border-radius:3cqw;' : collage ? 'border:0.5cqw solid #000;' : ''}}
  .media img,.media video{width:100%;height:100%;object-fit:cover;object-position:${crop(input.cropX)}% ${crop(input.cropY)}%}.missing{font-size:2.2cqw}
  .logo img,.footer img{width:100%;height:100%;object-fit:contain;object-position:left center}.badge{display:flex;gap:1cqw;align-items:center;overflow:hidden;font-size:${white ? 2.4 : 2.1}cqw;font-weight:700;font-style:italic}.badge span{background:#F1FF32;color:#000;padding:.25cqw .8cqw;border-radius:.55cqw;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis}
  .headline{margin:0;font-size:${size / 10.8}cqw;line-height:1.1;letter-spacing:-.17cqw;font-weight:${white ? 400 : 700};overflow:hidden;overflow-wrap:anywhere}.headline strong{font-weight:800}.headline span{${collage ? 'background:#000;color:#F1FF32;box-decoration-break:clone;-webkit-box-decoration-break:clone;padding:0 .8cqw;' : ''}}
  .source{font-size:${white ? 1.55 : 2.1}cqw;line-height:1.2;overflow:hidden;overflow-wrap:anywhere}.inset{position:absolute;overflow:hidden;border:${collage ? '.6cqw solid #000' : '.5cqw solid #faf4e3'};border-radius:${collage ? '0' : '50%'};${collage ? 'box-shadow:1.2cqw 1.2cqw 0 #000;' : ''}}.inset img{width:100%;height:100%;object-fit:cover;object-position:${crop(input.secondaryCropX)}% ${crop(input.secondaryCropY)}%}
  </style></head><body><main>
  ${input.overlay ? `<div class="box" style="inset:0;background:${l.background};clip-path:polygon(0% 0%,0% 100%,100% 100%,100% 0%,0% 0%,${l.media.x / 10.8}% ${l.media.y / l.height * 100}%,${(l.media.x + l.media.width) / 10.8}% ${l.media.y / l.height * 100}%,${(l.media.x + l.media.width) / 10.8}% ${(l.media.y + l.media.height) / l.height * 100}%,${l.media.x / 10.8}% ${(l.media.y + l.media.height) / l.height * 100}%,${l.media.x / 10.8}% ${l.media.y / l.height * 100}%)"></div>` : ''}
  <div class="box media" style="${pos(l.media)}">${image}</div>
  ${input.secondaryImageUrl ? `<div class="inset" style="${pos(l.inset)}"><img src="${esc(input.secondaryImageUrl)}" alt="Photo inset"></div>` : ''}
  <div class="box logo" style="${pos(l.logo)}"><img src="${esc(input.logoUrl || '/logos/logo-mokultur.png')}" alt="Mokultur"></div>
  <div class="box badge" style="${pos(l.badge)}">${badges}</div>
  <h1 class="box headline" style="${pos(l.headline)}"><span>${formatEditorialText(headline)}</span></h1>
  <div class="box source" style="${pos(l.source)}">${esc(input.source)}</div>
  ${white ? `<div class="box footer" style="${pos(l.footer)}"><img src="${esc(input.footerUrl || '/logos/footer-mokultur.png')}" alt="Instagram @mokultur · mokultur.com · TikTok @mokultur"></div>` : ''}
  </main></body></html>`;
}
