/**
 * Workspace brand identity: the logos, social handles, texts and colours that a workspace's
 * outputs carry. Stored as JSON in `workspaces.brand` (one identity per workspace, read when an
 * output is rendered); `name` is the workspace name and is not stored.
 *
 * Templates never hard-code an identity. They take the brand (texts, handles, logo names) and
 * BrandAssets (the logo/footer images, as URLs in the browser or data URIs in the renderers),
 * and leave an element out when the brand has nothing for it: a new workspace with an empty
 * brand renders without logos, handles or watermark rather than borrowing another media's.
 *
 * Pure and browser-safe.
 */
export interface WorkspaceBrand {
  /** The workspace name (alt text of the main logo when it has no name of its own). */
  name: string;
  /** Main logo ("Logo utama"): an upload (`/api/storage/branding/...`) or a bundled `/logos/...` file. */
  primaryLogoUrl: string;
  primaryLogoName: string;
  /** Second logo ("Logo kedua"), drawn next to the main one when a template shows both. */
  secondaryLogoUrl: string;
  secondaryLogoName: string;
  /**
   * Optional versions of the two logos for dark backgrounds (a white logo, say). A design whose
   * logo sits on a dark page draws these instead (brandLogos with onDark); empty: the logo itself.
   */
  primaryLogoDarkUrl: string;
  secondaryLogoDarkUrl: string;
  /**
   * Optional mascot (transparent pictures) for the Cahaya and Arcade designs. `mascotUrl` is the
   * main picture (waving); the others are its poses, and a missing pose shows the main picture.
   */
  mascotUrl: string;
  mascotPointUrl: string;
  mascotThinkUrl: string;
  mascotLaughUrl: string;
  mascotThumbUrl: string;
  mascotHeartUrl: string;
  /** The mascot's name: "Kata <name>", the label on a game dialog. Empty: neutral words. */
  mascotName: string;
  /** Optional one-colour main logo in white (memorial posts); light pages show it inverted. */
  monoLogoUrl: string;
  /** Optional logo for the Arcade designs, drawn instead of the main one. */
  arcadeLogoUrl: string;
  /** Optional ready-made social footer image; without it the footer is drawn from the handles. */
  socialFooterUrl: string;
  instagram: string;
  website: string;
  tiktok: string;
  youtube: string;
  x: string;
  /** Short uppercase mark (text watermark, "<watermark> PERSPEKTIF" labels). */
  watermark: string;
  /** Default author on single images ("Oleh <byline>"). */
  byline: string;
  /** News label (e.g. "KABAR NEWS"): headline-top reels, news posters and news-new highlights. */
  tagline: string;
  /** Category every caption gets first ("Info Kultur, Anime") and the badge fallback. */
  category: string;
  /**
   * What the workspace posts about ("budaya pop: anime, film, game", "kopi dan kuliner"): the AI
   * writes as an editor for that topic. Empty: a general social media editor.
   */
  topic: string;
  /** Emphasis colour (bold headline words). Empty: the template's own colour. */
  accent: string;
  /** Headline ink. */
  ink: string;
  /** Badge/highlight colour. */
  highlight: string;
}

export type BrandTextKey = Exclude<keyof WorkspaceBrand, "name">;
export const BRAND_KEYS: BrandTextKey[] = [
  "primaryLogoUrl", "primaryLogoName", "secondaryLogoUrl", "secondaryLogoName", "primaryLogoDarkUrl", "secondaryLogoDarkUrl", "mascotUrl", "mascotPointUrl", "mascotThinkUrl", "mascotLaughUrl", "mascotThumbUrl", "mascotHeartUrl", "monoLogoUrl", "arcadeLogoUrl", "mascotName", "socialFooterUrl",
  "instagram", "website", "tiktok", "youtube", "x", "watermark", "byline", "tagline", "category", "topic", "accent", "ink", "highlight",
];
export const BRAND_URL_KEYS = ["primaryLogoUrl", "secondaryLogoUrl", "primaryLogoDarkUrl", "secondaryLogoDarkUrl", "mascotUrl", "mascotPointUrl", "mascotThinkUrl", "mascotLaughUrl", "mascotThumbUrl", "mascotHeartUrl", "monoLogoUrl", "arcadeLogoUrl", "socialFooterUrl"] as const;
export const BRAND_HANDLE_KEYS = ["instagram", "website", "tiktok", "youtube", "x"] as const;
export const BRAND_COLOR_KEYS = ["accent", "ink", "highlight"] as const;

export const BRAND_LIMITS = { name: 60, handle: 60, website: 100, watermark: 30, byline: 60, tagline: 40, category: 40, topic: 120, mascot: 24 } as const;

/** A workspace that has not entered its brand yet: no logos, no handles, no texts. */
export const EMPTY_BRAND: WorkspaceBrand = Object.freeze({
  name: "", primaryLogoUrl: "", primaryLogoName: "", secondaryLogoUrl: "", secondaryLogoName: "", primaryLogoDarkUrl: "", secondaryLogoDarkUrl: "", mascotUrl: "", mascotPointUrl: "", mascotThinkUrl: "", mascotLaughUrl: "", mascotThumbUrl: "", mascotHeartUrl: "", mascotName: "", monoLogoUrl: "", arcadeLogoUrl: "", socialFooterUrl: "",
  instagram: "", website: "", tiktok: "", youtube: "", x: "",
  watermark: "", byline: "", tagline: "", category: "", topic: "", accent: "", ink: "", highlight: "",
}) as WorkspaceBrand;

/** The mascot's poses: each its own optional picture (see WorkspaceBrand.mascotUrl). */
export type MascotPose = "sapa" | "tunjuk" | "pikir" | "tawa" | "jempol" | "hati";
export const MASCOT_POSES = [
  { id: "sapa", name: "Menyapa", key: "mascotUrl" },
  { id: "tunjuk", name: "Menunjuk", key: "mascotPointUrl" },
  { id: "pikir", name: "Berpikir", key: "mascotThinkUrl" },
  { id: "tawa", name: "Tertawa", key: "mascotLaughUrl" },
  { id: "jempol", name: "Jempol", key: "mascotThumbUrl" },
  { id: "hati", name: "Bentuk hati", key: "mascotHeartUrl" },
] as const satisfies ReadonlyArray<{ id: MascotPose; name: string; key: keyof WorkspaceBrand }>;
/** The picture for a pose: its own, else the main one; "" without a mascot. */
export function brandMascot(brand: Partial<WorkspaceBrand> | null | undefined, pose: string): string {
  const key = MASCOT_POSES.find((entry) => entry.id === pose)?.key;
  return (key && brand?.[key]) || brand?.mascotUrl || "";
}

const HEX = /^#[0-9a-f]{6}$/i;
const BUNDLED = /^\/logos\/[a-z0-9][a-z0-9._-]*\.(png|svg|webp|jpe?g)$/i;
/** Same rule as validReelsBrandUrl (reels-card.ts): files uploaded through /api/branding/upload. */
const UPLOADED = /^\/api\/storage\/branding\/[a-zA-Z0-9_./-]+$/;

/** An uploaded branding file, or one of the logo files bundled with the app (`/logos/...`). */
export function validBrandAssetUrl(value: unknown): boolean {
  if (value === "" || value === undefined) return true;
  return typeof value === "string" && !value.includes("..") && (BUNDLED.test(value) || UPLOADED.test(value));
}

const LABELS: Record<BrandTextKey, string> = {
  primaryLogoUrl: "Logo utama", primaryLogoName: "Nama logo utama", secondaryLogoUrl: "Logo kedua", secondaryLogoName: "Nama logo kedua",
  primaryLogoDarkUrl: "Logo utama untuk latar gelap", secondaryLogoDarkUrl: "Logo kedua untuk latar gelap",
  mascotUrl: "Maskot", mascotPointUrl: "Maskot menunjuk", mascotThinkUrl: "Maskot berpikir", mascotLaughUrl: "Maskot tertawa", mascotThumbUrl: "Maskot jempol", mascotHeartUrl: "Maskot membentuk hati",
  mascotName: "Nama maskot", monoLogoUrl: "Logo putih satu warna", arcadeLogoUrl: "Logo untuk desain Arcade",
  socialFooterUrl: "Gambar footer media sosial", instagram: "Instagram", website: "Website", tiktok: "TikTok", youtube: "YouTube", x: "X",
  watermark: "Watermark", byline: "Byline", tagline: "Tagline", category: "Kategori utama", topic: "Topik konten", accent: "Warna aksen", ink: "Warna tinta", highlight: "Warna sorotan",
};
const maxLength = (key: BrandTextKey): number =>
  key === "website" ? BRAND_LIMITS.website : key === "watermark" ? BRAND_LIMITS.watermark : key === "byline" ? BRAND_LIMITS.byline
    : key === "tagline" ? BRAND_LIMITS.tagline : key === "category" ? BRAND_LIMITS.category : key === "topic" ? BRAND_LIMITS.topic
    : key === "mascotName" ? BRAND_LIMITS.mascot
    : key === "primaryLogoName" || key === "secondaryLogoName" ? BRAND_LIMITS.name : BRAND_LIMITS.handle;

/** Returns an Indonesian message for the first problem, or null when the brand can be saved. */
export function validateBrand(input: unknown): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Data brand tidak valid.";
  const value = input as Record<string, unknown>;
  for (const key of BRAND_KEYS) {
    const field = value[key];
    if (field === undefined || field === null) continue;
    if (typeof field !== "string") return `${LABELS[key]} tidak valid.`;
    if ((BRAND_URL_KEYS as readonly string[]).includes(key)) {
      if (!validBrandAssetUrl(field.trim())) return `${LABELS[key]}: unggah gambar lewat halaman Brand.`;
      continue;
    }
    if ((BRAND_COLOR_KEYS as readonly string[]).includes(key)) {
      if (field.trim() && !HEX.test(field.trim())) return `${LABELS[key]}: gunakan warna hex enam digit, misalnya #F1FF32.`;
      continue;
    }
    if (field.trim().length > maxLength(key)) return `${LABELS[key]} maksimal ${maxLength(key)} karakter.`;
    if (/[<>]/.test(field)) return `${LABELS[key]} tidak boleh berisi < atau >.`;
  }
  return null;
}

/** A complete brand from stored JSON: known keys only, trimmed strings, colours upper-cased. */
export function normalizeBrand(input: unknown, name = ""): WorkspaceBrand {
  const value = input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : {};
  const brand: WorkspaceBrand = { ...EMPTY_BRAND, name: String(name || "").trim() };
  for (const key of BRAND_KEYS) {
    const field = typeof value[key] === "string" ? (value[key] as string).trim().slice(0, key.endsWith("Url") ? 512 : maxLength(key)) : "";
    if ((BRAND_URL_KEYS as readonly string[]).includes(key) && !validBrandAssetUrl(field)) continue;
    if ((BRAND_COLOR_KEYS as readonly string[]).includes(key)) { brand[key] = HEX.test(field) ? field.toUpperCase() : ""; continue; }
    brand[key] = field;
  }
  return brand;
}

/** Only the stored keys (no workspace name), for workspaces.brand. */
export function storedBrand(brand: WorkspaceBrand): Record<BrandTextKey, string> {
  return Object.fromEntries(BRAND_KEYS.map((key) => [key, brand[key]])) as Record<BrandTextKey, string>;
}

/** What the editor hint lists as missing: logos and handles a template may want. */
export function brandGaps(brand: WorkspaceBrand): string[] {
  const gaps: string[] = [];
  if (!brand.primaryLogoUrl) gaps.push("logo utama");
  if (!BRAND_HANDLE_KEYS.some((key) => brand[key]) && !brand.socialFooterUrl) gaps.push("akun media sosial");
  return gaps;
}

// ---------------------------------------------------------------------------------------------
// Logos

/**
 * Logo choices stored in output configs (`logoType`, editorial `logoVariant`). The key names
 * are historical and stay so saved outputs keep working; this is the only place they map onto
 * a brand: dual = main + second logo, mokultur = main, ngobrolin = second, custom = uploaded.
 */
export type LogoChoice = "dual" | "mokultur" | "ngobrolin" | "custom" | "none";
export const LOGO_CHOICES: LogoChoice[] = ["dual", "mokultur", "ngobrolin", "custom", "none"];
export const LOGO_CHOICE_LABELS: Record<LogoChoice, string> = {
  dual: "Keduanya", mokultur: "Logo utama", ngobrolin: "Logo kedua", custom: "Logo unggahan", none: "Tanpa logo",
};
export const FOOTER_CHOICE_LABELS: Record<string, string> = {
  "official-socials": "Media sosial resmi", "logo-single": "Logo utama", text: "Teks", custom: "Gambar unggahan", none: "Tanpa footer",
};

/** Images a template draws for the brand: URLs in the browser, data URIs in the renderers. */
export interface BrandAssets {
  brand: WorkspaceBrand;
  primaryLogo: string;
  secondaryLogo: string;
  socialFooter: string;
}

/** Brand assets as plain URLs (previews, the client renderer); `resolve` may rewrite each one. */
export function brandAssets(brand: WorkspaceBrand = EMPTY_BRAND, resolve: (url: string) => string = (url) => url): BrandAssets {
  return {
    brand,
    primaryLogo: brand.primaryLogoUrl ? resolve(brand.primaryLogoUrl) : "",
    secondaryLogo: brand.secondaryLogoUrl ? resolve(brand.secondaryLogoUrl) : "",
    socialFooter: brand.socialFooterUrl ? resolve(brand.socialFooterUrl) : "",
  };
}

export const primaryLogoName = (brand: WorkspaceBrand) => brand.primaryLogoName || brand.name;
export const secondaryLogoName = (brand: WorkspaceBrand) => brand.secondaryLogoName;

export interface BrandLogo { src: string; alt: string }

/**
 * The logos for a stored logo choice, in drawing order; empty slots are skipped. `custom` is the
 * output's own upload (falling back to the main logo when there is none, as before).
 */
export function brandLogos(assets: BrandAssets, choice: unknown, customUrl = "", onDark = false): BrandLogo[] {
  // On a dark page a logo with a version for dark backgrounds draws that one (only when the logo
  // itself is there, so a template without logos stays without).
  const dark = (key: "primaryLogoDarkUrl" | "secondaryLogoDarkUrl") => (onDark && typeof assets.brand?.[key] === "string" ? assets.brand[key] : "");
  const primarySrc = assets.primaryLogo ? dark("primaryLogoDarkUrl") || assets.primaryLogo : "";
  const secondarySrc = assets.secondaryLogo ? dark("secondaryLogoDarkUrl") || assets.secondaryLogo : "";
  const primary = primarySrc ? [{ src: primarySrc, alt: primaryLogoName(assets.brand) }] : [];
  const secondary = secondarySrc ? [{ src: secondarySrc, alt: secondaryLogoName(assets.brand) }] : [];
  if (choice === "none") return [];
  if (choice === "dual") return [...primary, ...secondary];
  if (choice === "ngobrolin") return secondary;
  if (choice === "custom" && customUrl) return [{ src: customUrl, alt: "Logo" }];
  return primary;
}

/**
 * Whether a page colour is dark enough that a logo on it should be its dark-background version:
 * white text reads better on it than black. Anything that is not a hex colour counts as light.
 */
export function isDarkSurface(color: unknown): boolean {
  const raw = typeof color === "string" ? color.trim() : "";
  const hex = /^#[0-9a-f]{3}$/i.test(raw) ? `#${[...raw.slice(1)].map((c) => c + c).join("")}` : raw;
  if (!HEX.test(hex)) return false;
  const channel = (offset: number) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  // Contrast with white beats contrast with black below ~0.179.
  return (1.05 / (lum + 0.05)) > ((lum + 0.05) / 0.05);
}

// ---------------------------------------------------------------------------------------------
// Texts

/** "<watermark> <suffix>", or just the suffix when the brand has no watermark. */
export function brandLabel(brand: WorkspaceBrand, suffix: string): string {
  return [brand.watermark, suffix].filter(Boolean).join(" ");
}

/** "<workspace> Music"-style default badge for the music template. */
export function brandMusicBadge(brand: WorkspaceBrand): string {
  return [brand.name, "Music"].filter(Boolean).join(" ").slice(0, 40);
}

/**
 * Template defaults that carry brand text. resolveTemplateConfig layers them over the built-in
 * design defaults when a brand is given, so new outputs start with the workspace's own words.
 */
export function brandTemplateDefaults(slug: string | undefined, brand: WorkspaceBrand): Record<string, unknown> {
  if (slug === "classic-white") return { category: brandCategory(brand, "Anime"), watermark: brand.watermark, taglineCopy: brand.tagline };
  if (slug === "split-editorial") return { taglineCopy: brandLabel(brand, "PERSPEKTIF") };
  if (slug === "reels-card") return { category: brandCategory(brand, "Music") };
  if (slug === "song-lyrics") return { badge: brandMusicBadge(brand) };
  // Music layouts (music-layouts.ts, slugs "music-…"): the brand's highlight is their accent colour.
  if (slug?.startsWith("music-")) return HEX.test(brand.highlight) ? { accentColor: brand.highlight.toUpperCase() } : {};
  // Reels Quote and Reels Compare (reels-designs.ts): their yellow is the brand's highlight colour.
  if (slug === "reels-quote") return HEX.test(brand.highlight) ? { accentColor: brand.highlight.toUpperCase(), quoteBoldColor: brand.highlight.toUpperCase() } : {};
  if (slug === "reels-compare") return HEX.test(brand.highlight) ? { highlightColor: brand.highlight.toUpperCase(), labelBBg: brand.highlight.toUpperCase() } : {};
  return {};
}

/** "<brand category>, <kind>" ("Info Kultur, Anime"), or just the kind. */
export function brandCategory(brand: WorkspaceBrand, kind = ""): string {
  return [brand.category, kind].filter(Boolean).join(", ");
}

// ---------------------------------------------------------------------------------------------
// Social handles

export type SocialKind = (typeof BRAND_HANDLE_KEYS)[number];
const SOCIAL_LABELS: Record<SocialKind, string> = { instagram: "Instagram", website: "", tiktok: "TikTok", youtube: "YouTube", x: "X" };

/** Handles in footer order (Instagram, website, TikTok, YouTube, X), empty ones skipped. */
export function brandHandles(brand: WorkspaceBrand): Array<{ kind: SocialKind; text: string }> {
  return BRAND_HANDLE_KEYS.filter((key) => brand[key]).map((kind) => ({ kind, text: brand[kind] }));
}

/** Accessible description of the social footer: "Instagram @kabarin · kabarin.id · TikTok @kabarin". */
export function brandHandleLine(brand: WorkspaceBrand): string {
  return brandHandles(brand).map(({ kind, text }) => [SOCIAL_LABELS[kind], text].filter(Boolean).join(" ")).join(" · ");
}

const esc = (value: string) => value.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

const ICONS: Record<SocialKind, string> = {
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none"/>',
  website: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  tiktok: '<path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 3c.4 2.6 2.2 4.4 5 4.6"/>',
  youtube: '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor" stroke="none"/>',
  x: '<path d="M4 4l16 16M20 4L4 20"/>',
};

/**
 * The social footer drawn from the handles (icon + text per account), for brands without a
 * footer image. `fontSize` is a CSS length; the row inherits colour unless one is given.
 * Returns "" when the brand has no handles.
 */
export function brandSocialFooterHtml(brand: WorkspaceBrand, options: { fontSize: string; color?: string; justify?: string } ): string {
  const handles = brandHandles(brand);
  if (!handles.length) return "";
  const items = handles.map(({ kind, text }) => `<span style="display:inline-flex;align-items:center;gap:.35em;white-space:nowrap"><svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[kind]}</svg>${esc(text)}</span>`).join("");
  return `<span class="brand-socials" role="img" aria-label="${esc(brandHandleLine(brand))}" style="display:flex;flex-wrap:nowrap;align-items:center;justify-content:${options.justify || "center"};gap:1.1em;font:700 ${options.fontSize}/1 Inter,Arial,sans-serif;${options.color ? `color:${options.color};` : ""}max-width:100%;overflow:hidden">${items}</span>`;
}

// ---------------------------------------------------------------------------------------------
// Reels templates (Reels Card, Music, Highlight) draw from one asset set.

export const BRAND_FONT_URL = "/fonts/InterVariable.woff2";
/** The Latin letters of the same font, 67 KB instead of 344 (scripts/build-app-fonts.py). */
export const BRAND_FONT_LATIN_URL = "/fonts/app/inter-latin-v1.woff2";
const BRAND_FONT_LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212";
/** Every other character. */
const BRAND_FONT_REST = "U+0100-0130,U+0132-0151,U+0154-1FFF,U+2070-20AB,U+20AD-2121,U+2123-218F,U+2194-2211,U+2213-10FFFF";

/**
 * The Inter of a reels design. A preview loads the Latin file, and the whole font only for a letter
 * outside it; both have the same outlines and widths. The renderer hands in the whole font (a data
 * URI) and gets it for everything.
 */
export function brandFontFace(font: string): string {
  const face = (url: string, range = "") => `@font-face{font-family:Inter;src:url('${esc(url)}') format('woff2');font-weight:100 900;font-display:block${range ? `;unicode-range:${range}` : ""}}`;
  return font === BRAND_FONT_URL ? face(font, BRAND_FONT_REST) + face(BRAND_FONT_LATIN_URL, BRAND_FONT_LATIN) : face(font);
}

export interface BrandRenderAssets extends BrandAssets {
  font: string;
  /** Pre-resolved per-output uploads (data URIs in the renderer). */
  customLogo?: string;
  customFooter?: string;
  partner?: string;
}

export function brandRenderAssets(brand: WorkspaceBrand = EMPTY_BRAND, extra: Partial<Omit<BrandRenderAssets, "brand">> = {}): BrandRenderAssets {
  return { ...brandAssets(brand), font: BRAND_FONT_URL, ...extra };
}

/** The brand fields an image design takes (EditorialInput / ImageSlideInput), as plain URLs. */
export function brandEditorialInput(brand: WorkspaceBrand = EMPTY_BRAND): { brand: WorkspaceBrand; logoUrl: string; logoAltUrl: string; footerUrl: string } {
  return { brand, logoUrl: brand.primaryLogoUrl, logoAltUrl: brand.secondaryLogoUrl, footerUrl: brand.socialFooterUrl };
}
