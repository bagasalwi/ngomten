/** Shared, browser-safe composition contract. All geometry uses export pixels. */
/**
 * The bottom of a 1080 × 1920 Reel that Instagram and TikTok cover with the caption, account name
 * and buttons (y 1500–1920). A card whose bottom edge sits in it is partly hidden in the apps.
 */
export const REELS_CAPTION_ZONE = 420;
/** The card's distance from the bottom that keeps it just above the caption zone. */
export const REELS_SAFE_CARD_BOTTOM = REELS_CAPTION_ZONE + 16;
import { brandCategory, brandLogos, brandRenderAssets, brandSocialFooterHtml, type BrandRenderAssets, type WorkspaceBrand } from "./brand";
import { blurBackdropFilter } from "./blur-backdrop";
import { dropUnsafeColors } from "./css-safety";
import { BADGE_PATH, TWEET_BADGE_COLORS, TWEET_THEMES, X_LOGO_PATH, formatTweetText, safeTweetAvatar, tweetIcon, tweetThemeOf, tweetVerifiedOf } from "./tweet-parts";
export const REELS_CARD_ID = "tmpl_mokultur_reels_card";
export const REELS_CARD_SLUG = "mokultur-reels-card";
export const isReelsCard = (id: unknown) => id === REELS_CARD_ID || id === REELS_CARD_SLUG;

export interface ReelsCardField {
  key: string; label: string; group: "Kartu" | "Logo" | "Badge" | "Judul" | "Subjudul" | "Kredit" | "Footer" | "Media";
  type: "number" | "color" | "select" | "checkbox";
  default: string | number | boolean; min?: number; max?: number; step?: number; options?: string[];
}
const number = (key: string, label: string, group: ReelsCardField["group"], value: number, min: number, max: number, step = 1): ReelsCardField => ({ key, label, group, type: "number", default: value, min, max, step });
const color = (key: string, label: string, group: ReelsCardField["group"], value: string): ReelsCardField => ({ key, label, group, type: "color", default: value });
const select = (key: string, label: string, group: ReelsCardField["group"], value: string, options: string[]): ReelsCardField => ({ key, label, group, type: "select", default: value, options });
const visible = (key: string, label: string, group: ReelsCardField["group"], value = true): ReelsCardField => ({ key, label, group, type: "checkbox", default: value });
const align = ["left", "center", "right"];
const fonts = ["Inter", "Arial", "Georgia"];
export const REELS_CARD_FIELDS: ReelsCardField[] = [
  color("cardBg", "Warna kartu", "Kartu", "#FFFFFF"), number("cardOpacity", "Opasitas latar", "Kartu", 1, 0, 1, .05),
  number("cardWidth", "Lebar (px)", "Kartu", 1024, 300, 1080), select("cardAlign", "Posisi kartu", "Kartu", "center", align),
  number("cardX", "Geser horizontal (px)", "Kartu", 0, -540, 540), number("cardBottom", "Jarak bawah (px)", "Kartu", 245, 0, 1500),
  number("cardPadding", "Padding (px)", "Kartu", 26, 0, 100), number("cardRadius", "Radius (px)", "Kartu", 48, 0, 200),
  number("cardGap", "Jarak elemen (px)", "Kartu", 18, 0, 80), number("cardBorderWidth", "Tebal bingkai (px)", "Kartu", 0, 0, 12),
  color("cardBorderColor", "Warna bingkai", "Kartu", "#FFFFFF"), visible("cardShadow", "Bayangan", "Kartu", false),
  number("logoWidth", "Lebar logo (px)", "Logo", 220, 40, 600), number("logoTop", "Jarak atas (px)", "Logo", 110, 0, 1700),
  number("logoX", "Geser horizontal (px)", "Logo", 0, -500, 500), number("logoOpacity", "Opasitas", "Logo", 1, 0, 1, .05),
  visible("showBadges", "Tampilkan badge", "Badge"), select("badgeFont", "Font", "Badge", "Inter", fonts),
  number("badgeSize", "Ukuran (px)", "Badge", 22, 12, 60), number("badgeWeight", "Ketebalan", "Badge", 700, 100, 900, 100),
  number("badgeGap", "Jarak badge (px)", "Badge", 16, 0, 80), number("badgePadding", "Padding (px)", "Badge", 8, 0, 40),
  number("badgeRadius", "Radius (px)", "Badge", 8, 0, 50), select("badgeAlign", "Perataan", "Badge", "left", align),
  select("headlineFont", "Font", "Judul", "Inter", fonts), number("headlineWeight", "Ketebalan", "Judul", 400, 100, 900, 100),
  select("headlineAlign", "Perataan", "Judul", "left", align),
  select("subtitleFont", "Font", "Subjudul", "Inter", fonts), number("subtitleSize", "Ukuran (px)", "Subjudul", 30, 16, 80),
  number("subtitleWeight", "Ketebalan", "Subjudul", 400, 100, 900, 100), number("subtitleLineHeight", "Tinggi baris", "Subjudul", 1.25, .8, 2, .05),
  select("subtitleAlign", "Perataan", "Subjudul", "left", align),
  visible("showSource", "Tampilkan kredit", "Kredit"), select("sourceFont", "Font", "Kredit", "Inter", fonts),
  number("sourceSize", "Ukuran (px)", "Kredit", 18, 12, 50), number("sourceWeight", "Ketebalan", "Kredit", 700, 100, 900, 100),
  color("sourceColor", "Warna", "Kredit", "#000000"), select("sourceAlign", "Perataan", "Kredit", "left", align),
  number("footerWidth", "Lebar (px)", "Footer", 330, 60, 800), number("footerOpacity", "Opasitas", "Footer", 1, 0, 1, .05),
  number("footerSize", "Ukuran teks (px)", "Footer", 18, 12, 50), color("footerColor", "Warna teks", "Footer", "#000000"),
  select("footerFont", "Font", "Footer", "Inter", fonts), select("footerAlign", "Posisi", "Footer", "right", align),
  number("footerGap", "Jarak kredit/footer (px)", "Footer", 20, 0, 100),
  color("mediaBg", "Warna latar", "Media", "#000000"), number("mediaOffsetX", "Geser horizontal (px)", "Media", 0, -1080, 1080),
  number("mediaDuration", "Durasi foto (detik)", "Media", 10, .1, 180, .1),
];

export const REELS_CARD_DEFAULTS = {
  ...Object.fromEntries(REELS_CARD_FIELDS.map(f => [f.key, f.default])),
  width: 1080, height: 1920, aspectRatio: "9:16", layoutStyle: REELS_CARD_SLUG,
  category: "Music", categoryBg: "#F1FF32", categoryColor: "#000000",
  headlineColor: "#000000", headlineBg: "transparent", headlineSize: 64, headlineLineHeight: 1.12, headlineLetterSpacing: -2,
  subtitleColor: "#475569", showSubtitle: false, mediaFit: "cover", mediaScale: 1, mediaOffsetY: 0, blurIntensity: 20,
  logoType: "dual", logoPosition: "center", logoScale: 1, badgeScale: 1, watermarkScale: 1, footerType: "official-socials",
  cardVisible: true, cardStartSeconds: 0, cardDurationSeconds: 5 as number | null,
  // "tweet": the card is a post from X (its account, text and counts; headline = the tweet's text).
  cardStyle: "editorial", tweetTheme: "light", tweetStats: true,
};
/** The X post a tweet-style card shows (filled by "Ambil tweet"); the text is the headline. */
export const REELS_TWEET_KEYS = ["tweetName", "tweetHandle", "tweetVerified", "tweetAvatar", "tweetDate", "tweetViews", "tweetReplies", "tweetReposts", "tweetLikes", "tweetUrl"] as const;
export type ReelsCardConfig = Record<string, any>;
/** Defaults under the config; with a brand, the default category is "<brand category>, Music". */
const mergeReelsCard = (config: ReelsCardConfig = {}, brand?: WorkspaceBrand): ReelsCardConfig =>
  ({ ...REELS_CARD_DEFAULTS, ...(brand ? { category: brandCategory(brand, "Music") } : {}), ...config });
/** As mergeReelsCard, without colours the HTML could not take (validateReelsCard reports those). */
export const resolveReelsCard = (config: ReelsCardConfig = {}, brand?: WorkspaceBrand): ReelsCardConfig => mergeReelsCard(dropUnsafeColors(config), brand);

export function cardLeft(c: ReelsCardConfig): number {
  return (c.cardAlign === "left" ? 0 : c.cardAlign === "right" ? 1080 - c.cardWidth : (1080 - c.cardWidth) / 2) + c.cardX;
}

/** Only allow uploaded branding paths, never arbitrary network/local filesystem URLs. */
export function validReelsBrandUrl(value: unknown): boolean {
  if (value === "" || value === undefined) return true;
  return typeof value === "string" && /^\/api\/storage\/branding\/[a-zA-Z0-9_./-]+$/.test(value) && !value.includes("..");
}

export function validateReelsCard(input: unknown, duration?: number): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Konfigurasi kartu tidak valid.";
  const c = mergeReelsCard(input);
  for (const f of REELS_CARD_FIELDS) {
    const v = c[f.key];
    if (f.type === "number" && (typeof v !== "number" || !Number.isFinite(v) || v < f.min! || v > f.max!)) return `${f.label}: nilai harus ${f.min}–${f.max}.`;
    if (f.type === "color" && (typeof v !== "string" || !/^#[\da-f]{6}$/i.test(v))) return `${f.label}: gunakan warna hex enam digit.`;
    if (f.type === "select" && !f.options!.includes(v)) return `${f.label}: pilihan tidak valid.`;
    if (f.type === "checkbox" && typeof v !== "boolean") return `${f.label}: nilai tidak valid.`;
  }
  for (const [key, min, max] of [["cardStartSeconds", 0, 180], ["headlineSize", 24, 140], ["headlineLineHeight", .8, 2], ["headlineLetterSpacing", -6, 10], ["mediaScale", .35, 2], ["mediaOffsetY", -1920, 1920], ["blurIntensity", 0, 40], ["logoScale", .1, 2], ["badgeScale", .35, 1.5], ["watermarkScale", .1, 2]] as const) {
    if (typeof c[key] !== "number" || !Number.isFinite(c[key]) || c[key] < min || c[key] > max) return `${key}: nilai harus ${min}–${max}.`;
  }
  if (c.cardDurationSeconds !== null && (typeof c.cardDurationSeconds !== "number" || !Number.isFinite(c.cardDurationSeconds) || c.cardDurationSeconds <= 0 || c.cardDurationSeconds > 180)) return "Durasi kartu harus lebih dari 0 dan maksimal 180 detik.";
  for (const key of ["cardVisible", "showSubtitle"]) if (typeof c[key] !== "boolean") return `${key}: nilai tidak valid.`;
  for (const key of ["categoryBg", "categoryColor", "headlineColor", "subtitleColor"]) if (!/^#[\da-f]{6}$/i.test(c[key])) return `${key}: warna tidak valid.`;
  for (const [key, values] of Object.entries({ mediaFit: ["cover", "contain", "blur-backdrop"], logoType: ["dual", "mokultur", "ngobrolin", "custom", "none"], logoPosition: align, footerType: ["official-socials", "logo-single", "text", "custom", "none"] })) if (!values.includes(c[key])) return `${key}: pilihan tidak valid.`;
  for (const key of ["customLogoUrl", "customFooterUrl"]) if (!validReelsBrandUrl(c[key])) return "Gunakan gambar branding yang diunggah ke Mokusocial.";
  if (!["editorial", "tweet"].includes(c.cardStyle)) return "Gaya kartu tidak valid.";
  if (!["light", "dim", "dark"].includes(c.tweetTheme) || typeof c.tweetStats !== "boolean") return "Tema tweet tidak valid.";
  if (c.tweetAvatar && !safeTweetAvatar(c.tweetAvatar)) return "Foto profil tweet tidak valid. Ambil ulang tweet-nya.";
  if (c.tweetVerified && !tweetVerifiedOf(c.tweetVerified)) return "Centang tweet tidak valid.";
  for (const key of REELS_TWEET_KEYS) if (key !== "tweetAvatar" && c[key] !== undefined && (typeof c[key] !== "string" || c[key].length > 200)) return `${key}: teks tidak valid.`;
  if (c.width !== 1080 || c.height !== 1920 || c.aspectRatio !== "9:16" || c.layoutStyle !== REELS_CARD_SLUG) return "Reels Card menggunakan ukuran tetap 1080 × 1920 (9:16).";
  if (cardLeft(c) < 0 || cardLeft(c) + c.cardWidth > 1080 || c.cardPadding * 2 + 100 > c.cardWidth) return "Kartu keluar dari kanvas. Kurangi lebar, padding, atau geseran horizontal.";
  if (duration !== undefined && c.cardVisible && c.cardStartSeconds >= duration) return "Mulai kartu harus sebelum akhir video.";
  return null;
}

export function reelsCardShown(config: ReelsCardConfig, time: number, duration = Infinity): boolean {
  const c = resolveReelsCard(config);
  const end = c.cardDurationSeconds === null ? duration : Math.min(duration, c.cardStartSeconds + c.cardDurationSeconds);
  return c.cardVisible && time >= c.cardStartSeconds && time < end;
}

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));
const rgba = (hex: string, opacity: number) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${opacity})`;
const justify = (a: string) => a === "left" ? "flex-start" : a === "right" ? "flex-end" : "center";
/** The workspace brand's logos and footer (brandRenderAssets), plus this output's uploads. */
export type ReelsCardAssets = BrandRenderAssets;
/** No brand: no logos or social footer. Pass brandRenderAssets(workspaceBrand) to draw them. */
export const REELS_CARD_ASSETS: ReelsCardAssets = brandRenderAssets();

/** HTML is shared by iframe preview and transparent server captures; it contains no scripts. */
/**
 * `options.hitTargets` (editor preview only): data-preview-task on the card's parts (badge, title,
 * subtitle, credit, footer) so a click there opens that panel; the render never sets it.
 */
export function renderReelsCardHtml(config: ReelsCardConfig, layer: "all" | "logo" | "card" = "all", assets: ReelsCardAssets = REELS_CARD_ASSETS, options: { hitTargets?: boolean } = {}): string {
  const c = resolveReelsCard(config);
  const hit = (task: string) => (options.hitTargets ? ` data-preview-task="${task}"` : "");
  const validation = validateReelsCard(c);
  if (validation) throw new Error(validation);
  const img = (src: string, style = "") => `<img src="${esc(src)}" style="display:block;object-fit:contain;max-width:100%;${style}" alt="">`;
  const customLogo = assets.customLogo || c.customLogoUrl;
  const logos = c.logoType === "custom" ? (customLogo ? [customLogo] : []) : brandLogos(assets, c.logoType).map((logo) => logo.src);
  const logoImages = logos.length === 2 ? logos.map((src: string) => img(src, "width:48%")).join("") : logos.length ? img(logos[0]) : "";
  const logoW = c.logoWidth * c.logoScale;
  const logoX = (c.logoPosition === "left" ? 28 : c.logoPosition === "right" ? 1052 - logoW : (1080 - logoW) / 2) + c.logoX;
  const logo = `<div id="reels-logo" style="position:absolute;top:${c.logoTop}px;left:${logoX}px;width:${logoW}px;display:flex;gap:4%;align-items:center;opacity:${c.logoOpacity}">${logoImages}</div>`;
  const categories = String(c.category ?? "").split(/[,/]/).map(s => s.trim()).filter(Boolean);
  const badges = c.showBadges && categories.length ? `<div${hit("kategori")} style="display:flex;flex-wrap:wrap;gap:${c.badgeGap}px;justify-content:${justify(c.badgeAlign)}">${categories.map(s => `<span style="font:${c.badgeWeight} ${c.badgeSize * c.badgeScale}px '${c.badgeFont}';background:${c.categoryBg};color:${c.categoryColor};padding:${c.badgePadding}px ${c.badgePadding * 1.5}px;border-radius:${c.badgeRadius}px">${esc(s)}</span>`).join("")}</div>` : "";
  const headline = esc(c.headline).replace(/\*\*([\s\S]+?)\*\*/g, '<strong style="font-weight:700">$1</strong>').replace(/\n/g, "<br>");
  const footerImage = c.footerType === "custom" ? assets.customFooter || c.customFooterUrl : c.footerType === "logo-single" ? assets.primaryLogo : assets.socialFooter;
  const footer = c.footerType === "none" ? "" : c.footerType === "text" ? esc(c.watermark || "")
    : footerImage ? img(footerImage, `width:100%;max-height:100px`)
    : c.footerType === "official-socials" ? brandSocialFooterHtml(assets.brand, { fontSize: `${c.footerSize}px`, justify: justify(c.footerAlign) }) : "";
  const credit = c.showSource && c.source ? `<div${hit("sumber")} style="flex:1 1 240px;font:${c.sourceWeight} ${c.sourceSize}px '${c.sourceFont}';color:${c.sourceColor};text-align:${c.sourceAlign}">${esc(c.source)}</div>` : "";
  const footerHtml = footer ? `<div${hit("footer")} style="width:${c.footerWidth * c.watermarkScale}px;max-width:100%;opacity:${c.footerOpacity};font:${c.footerSize}px '${c.footerFont}';color:${c.footerColor};text-align:${c.footerAlign};${c.footerAlign === "left" ? "order:-1" : c.footerAlign === "center" ? "margin:auto" : "margin-left:auto"}">${footer}</div>` : "";
  const card = c.cardStyle === "tweet" ? tweetCardSection(c) : `<section id="reels-card" style="position:absolute;left:${cardLeft(c)}px;bottom:${c.cardBottom}px;width:${c.cardWidth}px;padding:${c.cardPadding}px;border-radius:${c.cardRadius}px;background:${rgba(c.cardBg, c.cardOpacity)};border:${c.cardBorderWidth}px solid ${c.cardBorderColor};${c.cardShadow ? "box-shadow:0 12px 36px #0004;" : ""}display:flex;flex-direction:column;gap:${c.cardGap}px;overflow-wrap:anywhere">
    ${badges}<div${hit("judul")} style="font:${c.headlineWeight} ${c.headlineSize}px/${c.headlineLineHeight} '${c.headlineFont}';letter-spacing:${c.headlineLetterSpacing}px;color:${c.headlineColor};text-align:${c.headlineAlign}">${headline}</div>
    ${c.showSubtitle && c.subtitle ? `<div${hit("teks")} style="font:${c.subtitleWeight} ${c.subtitleSize}px/${c.subtitleLineHeight} '${c.subtitleFont}';text-align:${c.subtitleAlign};color:${c.subtitleColor}">${esc(c.subtitle)}</div>` : ""}
    ${credit || footerHtml ? `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:${c.footerGap}px">${credit}${footerHtml}</div>` : ""}
  </section>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>@font-face{font-family:Inter;src:url('${esc(assets.font)}') format('woff2');font-weight:100 900;font-display:block}*{box-sizing:border-box}html,body{margin:0;width:1080px;height:1920px;background:transparent;overflow:hidden}body{position:relative}</style></head><body>${layer !== "card" ? logo : ""}${layer !== "logo" ? card : ""}</body></html>`;
}

/**
 * The card as a post from X at the card's place and width: avatar, name with the account's badge,
 * @handle and the X mark, the text (the headline, X's blue for @mentions, #tags and links), time
 * and views, and the reply/repost/like counts. Badges, credit and footer belong to the editorial
 * style only; the brand logo stays above the video.
 */
function tweetCardSection(c: ReelsCardConfig): string {
  const t = TWEET_THEMES[tweetThemeOf(c.tweetTheme)];
  const pad = Math.max(c.cardPadding, 44);
  const name = String(c.tweetName || "").trim() || "Nama akun";
  const handle = String(c.tweetHandle || "").trim().replace(/^@/, "") || "username";
  const verified = tweetVerifiedOf(c.tweetVerified);
  const avatar = safeTweetAvatar(c.tweetAvatar);
  const shape = verified === "gold" ? "border-radius:18%" : "border-radius:50%";
  const avatarHtml = avatar
    ? `<img src="${avatar}" alt="" style="flex:none;width:112px;height:112px;object-fit:cover;${shape}">`
    : `<span style="flex:none;width:112px;height:112px;${shape};display:grid;place-items:center;background:#1D9BF0;color:#fff;font:700 50px Inter,Arial,sans-serif">${esc(name.slice(0, 1).toUpperCase())}</span>`;
  const badge = verified ? `<svg viewBox="0 0 24 24" style="flex:none;width:42px;height:42px" aria-hidden="true"><path fill="${TWEET_BADGE_COLORS[verified]}" d="${BADGE_PATH}"/></svg>` : "";
  const meta = [String(c.tweetDate || "").trim() ? esc(String(c.tweetDate).trim()) : "", String(c.tweetViews || "").trim() ? `<b style="color:${t.text};font-weight:700">${esc(String(c.tweetViews).trim())}</b> Tayangan` : ""].filter(Boolean).join(" · ");
  const stat = (icon: "reply" | "repost" | "like" | "bookmark" | "share", value = "") => `<span style="display:inline-flex;align-items:center;gap:12px"><span style="display:block;width:42px;height:42px">${tweetIcon(icon).replace("<svg ", '<svg style="display:block;width:100%;height:100%" ')}</span>${esc(String(value || "").trim())}</span>`;
  const stats = c.tweetStats ? `<div style="display:flex;justify-content:space-between;align-items:center;padding-top:26px;border-top:2px solid ${t.line};color:${t.muted};font:400 32px Inter,Arial,sans-serif">${stat("reply", c.tweetReplies)}${stat("repost", c.tweetReposts)}${stat("like", c.tweetLikes)}${stat("bookmark")}${stat("share")}</div>` : "";
  const border = c.cardBorderWidth > 0 ? `${c.cardBorderWidth}px solid ${c.cardBorderColor}` : `2px solid ${t.line}`;
  return `<section id="reels-card" data-card-style="tweet" style="position:absolute;left:${cardLeft(c)}px;bottom:${c.cardBottom}px;width:${c.cardWidth}px;padding:${pad}px ${pad}px ${Math.round(pad * .7)}px;border-radius:${c.cardRadius}px;background:${rgba(t.card, c.cardOpacity)};border:${border};${c.cardShadow ? "box-shadow:0 12px 36px #0004;" : ""}display:flex;flex-direction:column;gap:30px;color:${t.text};font-family:Inter,Arial,sans-serif;overflow-wrap:anywhere">
    <div style="display:flex;align-items:center;gap:26px">${avatarHtml}<div style="flex:1;min-width:0;display:grid;gap:6px"><div style="display:flex;align-items:center;gap:10px;min-width:0;font:700 42px/1.15 Inter,Arial,sans-serif"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(name)}</span>${badge}</div><div style="color:${t.muted};font:400 36px/1.15 Inter,Arial,sans-serif;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">@${esc(handle)}</div></div><svg viewBox="0 0 24 24" style="flex:none;align-self:flex-start;width:48px;height:48px;fill:${t.text}" aria-label="X"><path d="${X_LOGO_PATH}"/></svg></div>
    <div style="font:${c.headlineWeight} ${c.headlineSize}px/${c.headlineLineHeight} '${c.headlineFont}',Arial,sans-serif;text-align:left">${formatTweetText(c.headline).replace(/<span class="link">/g, '<span style="color:#1D9BF0">')}</div>
    ${meta ? `<div style="color:${t.muted};font:400 32px/1.3 Inter,Arial,sans-serif">${meta}</div>` : ""}
    ${stats}
  </section>`;
}

/** DOM measurement used in both preview and capture after fonts and images load. */
export function reelsCardOverflow(doc: Document): string | null {
  const card = doc.getElementById("reels-card");
  if (card) {
    const bounds = card.getBoundingClientRect();
    if (bounds.top < 280 || bounds.height > 1250 || card.scrollWidth > card.clientWidth + 2) return "Teks/kartu terlalu besar. Kurangi teks, ukuran font, padding, atau jarak bawah.";
  }
  const logo = doc.getElementById("reels-logo");
  if (logo && logo.children.length) {
    const b = logo.getBoundingClientRect();
    if (b.left < 0 || b.right > 1080 || b.bottom > 1920) return "Logo keluar dari kanvas. Sesuaikan posisi atau ukurannya.";
  }
  return null;
}

/** Matches CSS object-fit followed by scale + translation about the canvas center. */
export function reelsCardVideoFilter(config: ReelsCardConfig, duration: number): string {
  const c = resolveReelsCard(config);
  const validation = validateReelsCard(c, duration);
  if (validation) throw new Error(validation);
  const fit = c.mediaFit === "cover" ? "increase" : "decrease";
  const sizeW = Math.round(1080 * c.mediaScale / 2) * 2, sizeH = Math.round(1920 * c.mediaScale / 2) * 2;
  const bg = c.mediaFit === "blur-backdrop"
    ? `[base]split[foreground][back];[back]${blurBackdropFilter(c.blurIntensity)}[bg]`
    : `[base]null[foreground];color=c=${c.mediaBg.replace("#", "0x")}:s=1080x1920:r=30:d=${duration}[bg]`;
  const end = c.cardDurationSeconds === null ? duration : Math.min(duration, c.cardStartSeconds + c.cardDurationSeconds);
  return `[0:v]setpts=PTS-STARTPTS,setsar=1,fps=30[base];${bg};[foreground]scale=${sizeW}:${sizeH}:force_original_aspect_ratio=${fit}:flags=lanczos[fg];[bg][fg]overlay=x=(W-w)/2+${c.mediaOffsetX}:y=(H-h)/2+${c.mediaOffsetY}:shortest=1[media];[media][1:v]overlay=0:0:eof_action=repeat[branded];[branded][2:v]overlay=0:0:eof_action=repeat:enable='${c.cardVisible ? `gte(t,${c.cardStartSeconds})*lt(t,${end})` : "0"}'[out]`;
}
