/**
 * Three 9:16 reels designs on the overlay-template pattern (Reels Card, Highlight, the music layouts):
 *  - Quote ("Kutipan Karakter"): the clip large over its own blurred, darkened copy, a big quote mark,
 *    the quote (revealed word by word with the spoken dialogue when word timings exist), the original
 *    line and "Karakter · Seri, Episode N";
 *  - Compare ("Perbandingan"): two stacked media frames (the main media A and a second media B) with
 *    pill labels and a VS capsule, a headline with a **bold** highlight and one caption line; both
 *    play together (audio from A) or one after the other;
 *  - Facts ("Fakta Menarik"): the clip on top and a white card that changes through 2–5 facts
 *    ("FAKTA #n", position dots, title, body, source).
 * Each is its own bank template (id + slug) so workspaces enable them one by one. Rendering: static
 * overlay layers and the animated units (quote words, fact contents) captured in Chromium from the
 * same HTML the editor preview shows (reels-designs-html.ts), placed and animated by the ffmpeg graph
 * (reels-designs-filter.ts), which ends in [out] so auto subtitles still apply.
 * All geometry is export pixels (1080 × 1920). Browser-safe: editor, API validation, worker, renderer.
 */
import { brandTemplateDefaults, type WorkspaceBrand } from "./brand";
import { CJK_CHAR } from "./timed-text";
import { dropUnsafeColors } from "./css-safety";
import { boldRuns } from "./music-layouts";

export type ReelsDesignKind = "quote" | "compare" | "facts";
export interface ReelsDesignInfo {
  kind: ReelsDesignKind;
  id: string;
  slug: string;
  /** Neutral bank name (workspaces may show their own display name). */
  name: string;
  /** Editor description (Indonesian). */
  desc: string;
}

export const REELS_QUOTE_ID = "tmpl_reels_quote";
export const REELS_COMPARE_ID = "tmpl_reels_compare";
export const REELS_FACTS_ID = "tmpl_reels_facts";

export const REELS_DESIGNS: readonly ReelsDesignInfo[] = [
  { kind: "quote", id: REELS_QUOTE_ID, slug: "reels-quote", name: "Reels Quote", desc: "Klip besar di atas latar blur, kutipan karakter yang muncul kata demi kata bersama dialognya, baris asli, dan nama karakter." },
  { kind: "compare", id: REELS_COMPARE_ID, slug: "reels-compare", name: "Reels Compare", desc: "Dua media bertumpuk dengan label dan kapsul VS, judul bersorot, satu baris keterangan. Diputar bersamaan atau bergantian." },
  { kind: "facts", id: REELS_FACTS_ID, slug: "reels-facts", name: "Reels Facts", desc: "Klip di atas, kartu putih yang berganti 2–5 fakta: nomor, judul, isi, dan sumber." },
];

export const reelsDesignOf = (idOrSlug: unknown): ReelsDesignInfo | undefined =>
  REELS_DESIGNS.find((design) => design.id === idOrSlug || design.slug === idOrSlug);
export const isReelsDesign = (idOrSlug: unknown) => Boolean(reelsDesignOf(idOrSlug));
export const isReelsQuote = (idOrSlug: unknown) => reelsDesignOf(idOrSlug)?.kind === "quote";
export const isReelsCompare = (idOrSlug: unknown) => reelsDesignOf(idOrSlug)?.kind === "compare";
export const isReelsFacts = (idOrSlug: unknown) => reelsDesignOf(idOrSlug)?.kind === "facts";

// ---------------------------------------------------------------------------------------------
// Fields

export interface ReelsDesignField {
  key: string; label: string; group: string;
  type: "number" | "color" | "select" | "checkbox";
  default: string | number | boolean; min?: number; max?: number; step?: number; options?: string[];
  /** Option labels shown in the editor (same order as options). */
  optionLabels?: string[];
  /** Shown in the editor only while another field has this value (e.g. the colour of a colour background). */
  when?: { key: string; equals: string | number | boolean };
}
const when = (field: ReelsDesignField, key: string, equals: ReelsDesignField["default"]): ReelsDesignField => ({ ...field, when: { key, equals } });
const number = (key: string, label: string, group: string, value: number, min: number, max: number, step = 1): ReelsDesignField => ({ key, label, group, type: "number", default: value, min, max, step });
const color = (key: string, label: string, group: string, value: string): ReelsDesignField => ({ key, label, group, type: "color", default: value });
const select = (key: string, label: string, group: string, value: string, options: string[], optionLabels?: string[]): ReelsDesignField => ({ key, label, group, type: "select", default: value, options, optionLabels });
const toggle = (key: string, label: string, group: string, value = true): ReelsDesignField => ({ key, label, group, type: "checkbox", default: value });

const LOGO_OPTIONS = ["dual", "mokultur", "ngobrolin", "none"];
const LOGO_LABELS = ["Keduanya", "Logo utama", "Logo kedua", "Tanpa logo"];
const logoFields = (height: number, top: number): ReelsDesignField[] => [
  select("logoType", "Pilihan logo", "Logo", "dual", LOGO_OPTIONS, LOGO_LABELS),
  number("logoHeight", "Ukuran logo (px)", "Logo", height, 24, 240), number("logoGap", "Jarak antarlogo (px)", "Logo", 26, 0, 200),
  number("logoTop", "Jarak atas (px)", "Logo", top, 0, 1800), number("logoX", "Geser horizontal (px)", "Logo", 0, -500, 500),
];
/** One clip frame (Quote, Facts): size, position, corners and the crop (focus + zoom). */
const clipFields = (group: string, width: number, height: number, top: number, radius: number): ReelsDesignField[] => [
  number("boxWidth", "Lebar (px)", group, width, 300, 1080, 2), number("boxHeight", "Tinggi (px)", group, height, 200, 1700, 2),
  number("boxTop", "Jarak atas (px)", group, top, 0, 1800), number("boxX", "Geser horizontal (px)", group, 0, -540, 540),
  number("boxRadius", "Radius sudut (px)", group, radius, 0, 200),
  number("mediaFocusX", "Fokus horizontal (%)", group, 50, 0, 100), number("mediaFocusY", "Fokus vertikal (%)", group, 50, 0, 100),
  number("mediaZoom", "Zoom", group, 1, 1, 3, 0.05),
];
const frameFields = (side: "A" | "B", top: number): ReelsDesignField[] => {
  const group = `Media ${side}`;
  return [
    number(`frame${side}Width`, "Lebar (px)", group, 1080, 200, 1080, 2), number(`frame${side}Height`, "Tinggi (px)", group, 640, 120, 1700, 2),
    number(`frame${side}Top`, "Jarak atas (px)", group, top, 0, 1800), number(`frame${side}X`, "Geser horizontal (px)", group, 0, -540, 540),
    number(`focus${side}X`, "Fokus horizontal (%)", group, 50, 0, 100), number(`focus${side}Y`, "Fokus vertikal (%)", group, 50, 0, 100),
    number(`zoom${side}`, "Zoom", group, 1, 1, 3, 0.05),
  ];
};
const mediaDuration = number("mediaDuration", "Durasi foto (detik)", "Media", 10, 0.1, 180, 0.1);
export const QUOTE_FONTS = ["Noto Serif JP", "Noto Sans JP", "Inter"];

export const REELS_DESIGN_FIELDS: Record<ReelsDesignKind, ReelsDesignField[]> = {
  quote: [
    select("bgMode", "Jenis latar", "Latar", "blur", ["blur", "color"], ["Blur video", "Warna"]),
    when(color("bgColor", "Warna latar", "Latar", "#111111"), "bgMode", "color"),
    when(number("blurIntensity", "Blur latar", "Latar", 40, 0, 40), "bgMode", "blur"),
    when(number("bgDim", "Gelapkan latar", "Latar", 0.75, 0, 1, 0.05), "bgMode", "blur"),
    ...logoFields(64, 90),
    ...clipFields("Video", 900, 980, 220, 30),
    toggle("coverShadow", "Bayangan video", "Video"),
    select("quoteFont", "Font kutipan", "Kutipan", "Noto Serif JP", QUOTE_FONTS),
    number("textTop", "Jarak atas (px)", "Kutipan", 1215, 0, 1850), number("textX", "Jarak kiri (px)", "Kutipan", 110, 0, 900),
    number("textWidth", "Lebar (px)", "Kutipan", 860, 300, 1080, 2), number("textScale", "Skala teks", "Kutipan", 1, 0.5, 1.6, 0.01),
    toggle("showMark", "Tanda kutip besar", "Kutipan"), number("markSize", "Ukuran tanda kutip (px)", "Kutipan", 200, 60, 320),
    number("quoteSize", "Ukuran kutipan (px)", "Kutipan", 60, 24, 120), number("quoteLineHeight", "Jarak baris", "Kutipan", 1.25, 1, 2, 0.05),
    color("quoteColor", "Warna kutipan", "Kutipan", "#FFFFFF"), color("quoteBoldColor", "Warna kata **tebal**", "Kutipan", "#F1FF32"),
    number("originalSize", "Ukuran baris asli (px)", "Kutipan", 32, 14, 80), color("originalColor", "Warna baris asli", "Kutipan", "#FFFFFF"),
    number("originalOpacity", "Opasitas baris asli", "Kutipan", 0.67, 0, 1, 0.05),
    number("creditSize", "Ukuran nama karakter (px)", "Kutipan", 34, 14, 80), color("accentColor", "Warna aksen", "Kutipan", "#F1FF32"),
    number("revealFade", "Durasi muncul per kata (detik)", "Kutipan", 0.25, 0, 1, 0.05),
    number("subtextSize", "Ukuran (px)", "Teks tambahan", 34, 14, 80), color("subtextColor", "Warna", "Teks tambahan", "#FFFFFF"),
    number("subtextOpacity", "Opasitas", "Teks tambahan", 0.85, 0, 1, 0.05),
    select("footerType", "Isi footer", "Footer", "official-socials", ["official-socials", "none"], ["Media sosial resmi", "Tanpa footer"]),
    when(select("footerTone", "Warna footer", "Footer", "light", ["light", "dark"], ["Terang", "Gelap"]), "footerType", "official-socials"),
    when(number("footerHeight", "Tinggi footer (px)", "Footer", 40, 16, 120), "footerType", "official-socials"),
    when(number("footerBottom", "Jarak bawah (px)", "Footer", 70, 0, 600), "footerType", "official-socials"),
    mediaDuration,
  ],
  compare: [
    color("bgColor", "Warna latar", "Latar", "#111111"),
    ...logoFields(56, 70),
    number("headlineTop", "Jarak atas (px)", "Judul", 170, 0, 1800), number("headlineX", "Geser horizontal (px)", "Judul", 0, -540, 540),
    number("headlineWidth", "Lebar (px)", "Judul", 960, 300, 1080, 2), number("headlineSize", "Ukuran (px)", "Judul", 58, 24, 120),
    color("headlineColor", "Warna teks", "Judul", "#FFFFFF"), color("highlightColor", "Warna sorotan", "Judul", "#F1FF32"), color("highlightInk", "Warna teks sorotan", "Judul", "#111111"),
    ...frameFields("A", 350), ...frameFields("B", 1010),
    number("frameRadius", "Radius sudut (px)", "Bingkai", 0, 0, 120), number("dimInactive", "Gelapkan media yang berhenti", "Bingkai", 0.5, 0, 0.9, 0.05),
    toggle("showLabels", "Tampilkan label", "Label"), number("labelSize", "Ukuran (px)", "Label", 32, 14, 80),
    number("labelAX", "Label A dari kiri (px)", "Label", 40, 0, 1040), number("labelAY", "Label A dari atas (px)", "Label", 30, 0, 1600),
    number("labelBX", "Label B dari kiri (px)", "Label", 40, 0, 1040), number("labelBY", "Label B dari atas (px)", "Label", 30, 0, 1600),
    color("labelABg", "Warna label A", "Label", "#FFFFFF"), color("labelBBg", "Warna label B", "Label", "#F1FF32"), color("labelInk", "Warna teks label", "Label", "#000000"),
    toggle("showVs", "Tampilkan VS", "VS"), number("vsSize", "Ukuran (px)", "VS", 64, 24, 160),
    number("vsX", "Geser horizontal (px)", "VS", 0, -500, 500), number("vsY", "Geser vertikal (px)", "VS", 0, -900, 900),
    color("vsColor", "Warna kapsul", "VS", "#E5484D"), color("vsInk", "Warna teks", "VS", "#FFFFFF"),
    number("captionTop", "Jarak atas (px)", "Keterangan", 1690, 0, 1850), number("captionWidth", "Lebar (px)", "Keterangan", 940, 300, 1080, 2),
    number("captionSize", "Ukuran (px)", "Keterangan", 38, 16, 90), color("captionColor", "Warna", "Keterangan", "#FFFFFF"),
    mediaDuration,
  ],
  facts: [
    color("bgColor", "Warna latar", "Latar", "#F4F1FF"),
    ...logoFields(64, 90),
    ...clipFields("Video", 1080, 760, 220, 0),
    number("cardTop", "Jarak atas (px)", "Kartu", 900, 0, 1800), number("cardX", "Geser horizontal (px)", "Kartu", 0, -540, 540),
    number("cardWidth", "Lebar (px)", "Kartu", 980, 400, 1080, 2), number("cardScale", "Skala isi kartu", "Kartu", 1, 0.6, 1.4, 0.01),
    number("cardRadius", "Radius (px)", "Kartu", 36, 0, 80), color("cardBg", "Warna kartu", "Kartu", "#FFFFFF"), toggle("cardShadow", "Bayangan kartu", "Kartu"),
    color("accentColor", "Warna badge & titik", "Kartu", "#6B3FA0"), color("badgeInk", "Warna teks badge", "Kartu", "#FFFFFF"),
    toggle("showDots", "Titik posisi", "Kartu"), color("dotColor", "Warna titik berikutnya", "Kartu", "#DDD6EF"),
    number("titleSize", "Ukuran judul (px)", "Teks fakta", 60, 24, 110), color("titleColor", "Warna judul", "Teks fakta", "#111111"),
    number("bodySize", "Ukuran isi (px)", "Teks fakta", 38, 16, 80), color("bodyColor", "Warna isi", "Teks fakta", "#444444"),
    number("sourceSize", "Ukuran sumber (px)", "Teks fakta", 28, 12, 60), color("sourceColor", "Warna sumber", "Teks fakta", "#888888"),
    number("factTransition", "Durasi transisi (detik)", "Transisi", 0.4, 0, 1.5, 0.05),
    select("footerType", "Isi footer", "Footer", "official-socials", ["official-socials", "none"], ["Media sosial resmi", "Tanpa footer"]),
    number("footerHeight", "Tinggi footer (px)", "Footer", 40, 16, 120), number("footerBottom", "Jarak bawah (px)", "Footer", 70, 0, 600),
    mediaDuration,
  ],
};

// ---------------------------------------------------------------------------------------------
// Per-output texts

export interface ReelsFact {
  title: string;
  body: string;
  /** Required before render (never invented by the AI: drafts come with an empty source). */
  source: string;
  /** Seconds this fact stays; null = an even share of what the fixed facts leave. */
  seconds: number | null;
  /** Drafted by "Saran AI" and not yet marked as checked; blocks the render. */
  draft?: boolean;
}
export interface QuoteTiming {
  /** The spoken line on the source timeline (seconds). */
  start: number;
  end: number;
  /** Word timings of the spoken line (whisper/auto subtitles); without them the quote appears whole. */
  words?: Array<{ start: number; end: number; text: string }>;
  /** The spoken line's text and language, as picked from the transcript. */
  text?: string;
  language?: string;
}

export const REELS_TEXT_LIMITS = {
  quoteText: 300, quoteOriginal: 300, quoteCharacter: 80, quoteSeries: 120, quoteEpisode: 20, quoteSubtext: 160,
  headline: 200, caption: 240, labelA: 30, labelB: 30,
  factLabel: 20, factTitle: 120, factBody: 400, factSource: 160,
} as const;
export const FACTS_MIN = 2;
export const FACTS_MAX = 5;
export const FACT_SECONDS = { min: 0.5, max: 60 } as const;
export const emptyFact = (): ReelsFact => ({ title: "", body: "", source: "", seconds: null });

const OUTPUT_DEFAULTS: Record<ReelsDesignKind, Record<string, unknown>> = {
  quote: { quoteText: "", quoteOriginal: "", quoteCharacter: "", quoteSeries: "", quoteEpisode: "", quoteSubtext: "", quoteReveal: true, quoteTiming: null, quoteOffset: 0 },
  compare: { headline: "", caption: "", labelA: "TRAILER 1", labelB: "TRAILER 2", secondaryAssetId: "", playbackMode: "together" },
  facts: { factLabel: "FAKTA", facts: [emptyFact(), emptyFact()] },
};
/** Per-output keys: kept when switching between these designs' outputs, never a template default. */
export const REELS_OUTPUT_KEYS: Record<ReelsDesignKind, readonly string[]> = {
  quote: ["quoteText", "quoteOriginal", "quoteCharacter", "quoteSeries", "quoteEpisode", "quoteSubtext", "quoteReveal", "quoteTiming", "quoteOffset"],
  compare: ["headline", "caption", "labelA", "labelB", "secondaryAssetId", "playbackMode"],
  facts: ["factLabel", "facts"],
};
export const COMPARE_MODES = ["together", "sequence"] as const;
export const COMPARE_MODE_LABELS: Record<string, string> = { together: "Bersamaan", sequence: "Bergantian" };

export const REELS_DESIGN_DEFAULTS: Record<ReelsDesignKind, Record<string, any>> = Object.fromEntries(REELS_DESIGNS.map((design) => [design.kind, {
  width: 1080, height: 1920, aspectRatio: "9:16",
  ...Object.fromEntries(REELS_DESIGN_FIELDS[design.kind].map((f) => [f.key, f.default])),
  ...OUTPUT_DEFAULTS[design.kind],
  layoutStyle: design.slug,
}])) as unknown as Record<ReelsDesignKind, Record<string, any>>;

export type ReelsDesignConfig = Record<string, any>;
export function reelsDesignKind(config: ReelsDesignConfig): ReelsDesignKind {
  return reelsDesignOf(config?.layoutStyle)?.kind ?? "quote";
}
/** Defaults under the config: `idOrSlug` (or the config's layoutStyle) picks the design. */
export function resolveReelsDesign(config: ReelsDesignConfig = {}, idOrSlug?: string, brand?: WorkspaceBrand): ReelsDesignConfig {
  return mergeReelsDesign(dropUnsafeColors(config), idOrSlug, brand);
}
/** resolveReelsDesign with the config's colours as given (validateReelsDesign reports bad ones). */
function mergeReelsDesign(config: ReelsDesignConfig = {}, idOrSlug?: string, brand?: WorkspaceBrand): ReelsDesignConfig {
  const design = reelsDesignOf(idOrSlug) ?? reelsDesignOf(config?.layoutStyle) ?? REELS_DESIGNS[0];
  // With a brand: its highlight colour is the yellow of Quote and Compare (Mokultur: #F1FF32).
  const resolved = { ...REELS_DESIGN_DEFAULTS[design.kind], ...(brand ? brandTemplateDefaults(design.slug, brand) : {}), ...config };
  if (design.kind === "facts" && Array.isArray(resolved.facts)) resolved.facts = resolved.facts.map((fact: any) => ({ ...emptyFact(), ...(fact && typeof fact === "object" ? fact : {}) }));
  // Keys added to Quote later can already sit in an output's config with another template's value
  // (e.g. footerType "text" from Classic White): those fall back to Quote's default.
  if (design.kind === "quote") {
    for (const field of REELS_DESIGN_FIELDS.quote) {
      if (QUOTE_LATER_KEYS.has(field.key) && !fieldValueOk(field, resolved[field.key])) resolved[field.key] = field.default;
    }
  }
  return resolved;
}

/** Quote keys added after the first release (background colour, bold colour, extra text, footer). */
const QUOTE_LATER_KEYS = new Set(["bgMode", "bgColor", "quoteBoldColor", "subtextSize", "subtextColor", "subtextOpacity", "footerType", "footerTone", "footerHeight", "footerBottom"]);
function fieldValueOk(f: ReelsDesignField, v: unknown): boolean {
  if (f.type === "number") return typeof v === "number" && Number.isFinite(v) && v >= f.min! && v <= f.max!;
  if (f.type === "color") return typeof v === "string" && /^#[\da-f]{6}$/i.test(v);
  if (f.type === "select") return f.options!.includes(v as string);
  return typeof v === "boolean";
}

const finite = (value: unknown) => typeof value === "number" && Number.isFinite(value);
const text = (value: unknown, max: number) => typeof value === "string" && value.length <= max;

function validateTiming(timing: unknown): string | null {
  if (timing === null || timing === undefined) return null;
  if (typeof timing !== "object" || Array.isArray(timing)) return "Waktu kutipan tidak valid.";
  const t = timing as QuoteTiming;
  if (!finite(t.start) || !finite(t.end) || t.start < 0 || t.end <= t.start || t.end > 36000) return "Waktu kutipan tidak valid.";
  if (t.words !== undefined) {
    if (!Array.isArray(t.words) || t.words.length > 300) return "Waktu kata kutipan tidak valid.";
    for (const word of t.words) {
      if (!word || typeof word !== "object" || !finite(word.start) || !finite(word.end) || word.start < 0 || word.end < word.start || !text(word.text, 100)) return "Waktu kata kutipan tidak valid.";
    }
  }
  if (t.text !== undefined && !text(t.text, 400)) return "Waktu kutipan tidak valid.";
  if (t.language !== undefined && !text(t.language, 12)) return "Waktu kutipan tidak valid.";
  return null;
}

function validateFacts(facts: unknown, forRender: boolean): string | null {
  if (!Array.isArray(facts) || facts.length < FACTS_MIN || facts.length > FACTS_MAX) return `Isi ${FACTS_MIN}–${FACTS_MAX} fakta.`;
  for (let i = 0; i < facts.length; i++) {
    const f = facts[i] as ReelsFact;
    const n = i + 1;
    if (!f || typeof f !== "object" || Array.isArray(f)) return `Fakta #${n} tidak valid.`;
    if (!text(f.title, REELS_TEXT_LIMITS.factTitle)) return `Judul fakta #${n} maksimal ${REELS_TEXT_LIMITS.factTitle} karakter.`;
    if (!text(f.body, REELS_TEXT_LIMITS.factBody)) return `Isi fakta #${n} maksimal ${REELS_TEXT_LIMITS.factBody} karakter.`;
    if (!text(f.source, REELS_TEXT_LIMITS.factSource)) return `Sumber fakta #${n} maksimal ${REELS_TEXT_LIMITS.factSource} karakter.`;
    if (f.seconds !== null && (!finite(f.seconds) || f.seconds < FACT_SECONDS.min || f.seconds > FACT_SECONDS.max)) return `Durasi fakta #${n} harus ${FACT_SECONDS.min}–${FACT_SECONDS.max} detik, atau otomatis.`;
    if (f.draft !== undefined && typeof f.draft !== "boolean") return `Fakta #${n} tidak valid.`;
    if (/[<>]/.test(f.source)) return `Sumber fakta #${n} tidak boleh berisi < atau >.`;
  }
  if (!forRender) return null;
  for (let i = 0; i < facts.length; i++) {
    const f = facts[i] as ReelsFact;
    if (!f.title.trim()) return `Isi judul fakta #${i + 1} sebelum render.`;
    if (!f.source.trim()) return `Fakta #${i + 1} belum punya sumber. Isi sumbernya sebelum render.`;
    if (f.draft) return `Fakta #${i + 1} masih draf dari AI. Periksa isinya lalu tandai sudah diperiksa sebelum render.`;
  }
  return null;
}

/**
 * Value and layout validation (Indonesian messages). `forRender` also needs what the video cannot do
 * without: the quote text, media B, and a title and source for every fact (no unchecked AI drafts).
 * With `duration`, the fact durations must fit the clip.
 */
export function validateReelsDesign(input: unknown, options: { duration?: number; forRender?: boolean } = {}): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Konfigurasi template reels tidak valid.";
  const design = reelsDesignOf((input as ReelsDesignConfig).layoutStyle);
  if (!design) return "Template reels tidak dikenal.";
  const c = mergeReelsDesign(input as ReelsDesignConfig);
  for (const f of REELS_DESIGN_FIELDS[design.kind]) {
    const v = c[f.key];
    if (f.type === "number" && (typeof v !== "number" || !Number.isFinite(v) || v < f.min! || v > f.max!)) return `${f.label}: nilai harus ${f.min}–${f.max}.`;
    if (f.type === "color" && (typeof v !== "string" || !/^#[\da-f]{6}$/i.test(v))) return `${f.label}: gunakan warna hex enam digit.`;
    if (f.type === "select" && !f.options!.includes(v)) return `${f.label}: pilihan tidak valid.`;
    if (f.type === "checkbox" && typeof v !== "boolean") return `${f.label}: nilai tidak valid.`;
  }
  if (c.width !== 1080 || c.height !== 1920 || c.aspectRatio !== "9:16") return "Template ini menggunakan ukuran tetap 1080 × 1920 (9:16).";
  const forRender = Boolean(options.forRender);

  if (design.kind === "quote") {
    for (const key of ["quoteText", "quoteOriginal", "quoteCharacter", "quoteSeries", "quoteEpisode", "quoteSubtext"] as const) {
      if (!text(c[key], REELS_TEXT_LIMITS[key])) return `${QUOTE_LABELS[key]}: teks maksimal ${REELS_TEXT_LIMITS[key]} karakter.`;
    }
    if (typeof c.quoteReveal !== "boolean") return "Muncul kata demi kata: nilai tidak valid.";
    if (!finite(c.quoteOffset) || Math.abs(c.quoteOffset) > 10) return "Geser waktu kutipan harus -10–10 detik.";
    const timing = validateTiming(c.quoteTiming);
    if (timing) return timing;
    if (!onCanvas(reelsClipBoxes(c).a)) return "Video keluar dari kanvas. Geser atau perkecil videonya.";
    if (c.textX + c.textWidth > 1080) return "Teks kutipan keluar dari kanvas. Kurangi lebar atau jarak kiri.";
    if (forRender && !c.quoteText.trim()) return "Isi kutipan sebelum render.";
  }
  if (design.kind === "compare") {
    for (const key of ["headline", "caption", "labelA", "labelB"] as const) {
      if (!text(c[key], REELS_TEXT_LIMITS[key])) return `${COMPARE_LABELS[key]}: teks maksimal ${REELS_TEXT_LIMITS[key]} karakter.`;
    }
    if (!(COMPARE_MODES as readonly string[]).includes(c.playbackMode)) return "Mode putar: pilihan tidak valid.";
    if (typeof c.secondaryAssetId !== "string" || c.secondaryAssetId.length > 120) return "Media B tidak valid.";
    const boxes = reelsClipBoxes(c);
    if (!onCanvas(boxes.a) || !onCanvas(boxes.b!)) return "Bingkai media keluar dari kanvas. Geser atau perkecil bingkainya.";
    if (c.headlineWidth / 2 + Math.abs(c.headlineX) > 540 + 1) return "Judul keluar dari kanvas. Kurangi lebar atau geseran judul.";
    if (forRender && !c.secondaryAssetId) return "Pilih media B sebelum render.";
  }
  if (design.kind === "facts") {
    if (!text(c.factLabel, REELS_TEXT_LIMITS.factLabel)) return `Label badge: teks maksimal ${REELS_TEXT_LIMITS.factLabel} karakter.`;
    const facts = validateFacts(c.facts, forRender);
    if (facts) return facts;
    if (!onCanvas(reelsClipBoxes(c).a)) return "Video keluar dari kanvas. Geser atau perkecil videonya.";
    if (c.cardWidth / 2 + Math.abs(c.cardX) > 540 + 1) return "Kartu keluar dari kanvas. Kurangi lebar atau geseran kartu.";
    if (options.duration !== undefined) {
      const timeline = factTimeline(c, options.duration);
      if (typeof timeline === "string") return timeline;
    }
  }
  if (options.duration !== undefined && !(options.duration > 0)) return "Durasi media tidak valid.";
  return null;
}
const QUOTE_LABELS = { quoteText: "Kutipan", quoteOriginal: "Baris asli", quoteCharacter: "Karakter", quoteSeries: "Seri", quoteEpisode: "Episode", quoteSubtext: "Teks tambahan" } as const;
const COMPARE_LABELS = { headline: "Judul", caption: "Keterangan", labelA: "Label A", labelB: "Label B" } as const;

// ---------------------------------------------------------------------------------------------
// Geometry shared by the overlay HTML, the preview and the ffmpeg graph.

export interface ReelsBox { left: number; top: number; width: number; height: number }
/** ffmpeg places yuv420 overlays on even pixels: every box the graph draws uses even numbers. */
export const evenBox = (value: number) => 2 * Math.round(value / 2);
const onCanvas = (b: ReelsBox) => b.left < 1080 - 40 && b.left + b.width > 40 && b.top < 1920 - 40 && b.top + b.height > 40;

export interface ReelsClip {
  /** "a": the output's main media; "b": Compare's second media. */
  id: "a" | "b";
  box: ReelsBox;
  radius: number;
  focusX: number;
  focusY: number;
  zoom: number;
}
/** Where each clip is drawn and how it is cropped (CSS object-fit: cover + focus + zoom). */
export function reelsClipBoxes(config: ReelsDesignConfig): { a: ReelsBox; b?: ReelsBox } {
  return Object.fromEntries(reelsClips(config).map((clip) => [clip.id, clip.box])) as { a: ReelsBox; b?: ReelsBox };
}
export function reelsClips(config: ReelsDesignConfig): ReelsClip[] {
  const c = resolveReelsDesign(config);
  const kind = reelsDesignKind(c);
  const frame = (width: number, height: number, x: number, top: number): ReelsBox => {
    const w = evenBox(width), h = evenBox(height);
    return { left: evenBox((1080 - w) / 2 + x), top: evenBox(top), width: w, height: h };
  };
  if (kind === "compare") {
    return [
      { id: "a", box: frame(c.frameAWidth, c.frameAHeight, c.frameAX, c.frameATop), radius: c.frameRadius, focusX: c.focusAX, focusY: c.focusAY, zoom: c.zoomA },
      { id: "b", box: frame(c.frameBWidth, c.frameBHeight, c.frameBX, c.frameBTop), radius: c.frameRadius, focusX: c.focusBX, focusY: c.focusBY, zoom: c.zoomB },
    ];
  }
  return [{ id: "a", box: frame(c.boxWidth, c.boxHeight, c.boxX, c.boxTop), radius: c.boxRadius, focusX: c.mediaFocusX, focusY: c.mediaFocusY, zoom: c.mediaZoom }];
}

/** Compare: the VS capsule (centred between the two frames' centres, then offset). */
export function compareVsBox(config: ReelsDesignConfig): ReelsBox {
  const c = resolveReelsDesign(config);
  const { a, b } = reelsClipBoxes(c);
  const width = Math.round(c.vsSize * 2.8125), height = Math.round(c.vsSize * 2.1875);
  const cx = 540 + c.vsX, cy = (a.top + a.height / 2 + b!.top + b!.height / 2) / 2 + c.vsY;
  return { left: Math.round(cx - width / 2), top: Math.round(cy - height / 2), width, height };
}

// ---------------------------------------------------------------------------------------------
// Quote: words and their reveal

export interface QuoteToken {
  text: string;
  /** Whitespace before the token in the quote. */
  sep: "" | " " | "\n";
  /** Per character of `text` (code points): written as **bold** in the quote (drawn in quoteBoldColor). */
  bold?: boolean[];
}
const CLOSING = /^[、。，．！？」』）)・…,.!?:;]$/;

/** The quote's characters with their **bold** marks removed (an unmatched ** stays literal). */
function quoteChars(value: unknown): Array<{ ch: string; bold: boolean }> {
  return boldRuns(String(value ?? "").replace(/\r\n?/g, "\n")).flatMap((run) => Array.from(run.text, (ch) => ({ ch, bold: run.bold })));
}

/**
 * The quote as tokens: words, and for Japanese/Chinese/Korean runs one character each (punctuation
 * stays with the one before). `**bold**` marks are removed from the text and kept per character.
 */
export function quoteTokens(value: unknown): QuoteToken[] {
  const out: QuoteToken[] = [];
  const push = (chars: Array<{ ch: string; bold: boolean }>, sep: QuoteToken["sep"]) => {
    const token: QuoteToken = { text: chars.map((c) => c.ch).join(""), sep };
    if (chars.some((c) => c.bold)) token.bold = chars.map((c) => c.bold);
    out.push(token);
  };
  const lines: Array<Array<{ ch: string; bold: boolean }>> = [[]];
  for (const c of quoteChars(value)) {
    if (c.ch === "\n") lines.push([]);
    else lines[lines.length - 1].push(c);
  }
  lines.forEach((line, lineIndex) => {
    const words: Array<Array<{ ch: string; bold: boolean }>> = [];
    let word: Array<{ ch: string; bold: boolean }> = [];
    for (const c of line) {
      if (/\s/.test(c.ch)) { if (word.length) words.push(word); word = []; }
      else word.push(c);
    }
    if (word.length) words.push(word);
    words.forEach((chars, wordIndex) => {
      const sep: QuoteToken["sep"] = wordIndex > 0 ? " " : lineIndex > 0 && out.length ? "\n" : "";
      const text = chars.map((c) => c.ch).join("");
      if (!CJK_CHAR.test(text)) { push(chars, sep); return; }
      let piece: Array<{ ch: string; bold: boolean }> = [], first = true;
      for (const c of chars) {
        const last = piece.length ? piece[piece.length - 1].ch : "";
        if (piece.length && !CLOSING.test(c.ch) && (CJK_CHAR.test(c.ch) || CJK_CHAR.test(last))) {
          push(piece, first ? sep : "");
          first = false;
          piece = [];
        }
        piece.push(c);
      }
      if (piece.length) push(piece, first ? sep : "");
    });
  });
  return out;
}

/** A token's text split where its **bold** marks change. */
export function quoteTokenRuns(token: QuoteToken): Array<{ text: string; bold: boolean }> {
  const chars = Array.from(token.text);
  const runs: Array<{ text: string; bold: boolean }> = [];
  chars.forEach((ch, i) => {
    const bold = Boolean(token.bold?.[i]);
    const last = runs[runs.length - 1];
    if (last && last.bold === bold) last.text += ch;
    else runs.push({ text: ch, bold });
  });
  return runs;
}

/** Reveal steps are capped: longer quotes reveal a few words per step (each step is one capture). */
export const QUOTE_MAX_UNITS = 30;
/** Token indexes per reveal unit. */
export function quoteUnits(tokens: QuoteToken[]): number[][] {
  const per = Math.max(1, Math.ceil(tokens.length / QUOTE_MAX_UNITS));
  const units: number[][] = [];
  for (let i = 0; i < tokens.length; i += per) units.push(tokens.slice(i, i + per).map((_, k) => i + k));
  return units;
}

const normWord = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const weight = (value: string) => Math.max(1, normWord(value).length);

/**
 * When each reveal unit appears (seconds, output timeline), or null when the quote appears whole:
 * the reveal is off, or the picked line has no word timings. The same words as the spoken line take
 * their own word times; a translation follows the dialogue's pace (its share of characters).
 */
export function quoteRevealTimes(config: ReelsDesignConfig): number[] | null {
  const c = resolveReelsDesign(config);
  if (reelsDesignKind(c) !== "quote" || !c.quoteReveal) return null;
  const timing = c.quoteTiming as QuoteTiming | null;
  const words = (timing?.words ?? []).filter((word) => finite(word.start) && finite(word.end) && String(word.text ?? "").trim()).sort((a, b) => a.start - b.start);
  const tokens = quoteTokens(c.quoteText);
  if (!words.length || !tokens.length) return null;
  let times: number[];
  if (tokens.length === words.length && tokens.every((token, i) => normWord(token.text) === normWord(words[i].text))) {
    times = words.map((word) => word.start);
  } else {
    const spoken = words.map((word) => weight(word.text));
    const spokenTotal = spoken.reduce((sum, value) => sum + value, 0);
    const quoteTotal = tokens.reduce((sum, token) => sum + weight(token.text), 0);
    const timeAt = (fraction: number) => {
      const target = fraction * spokenTotal;
      let acc = 0;
      for (let j = 0; j < words.length; j++) {
        if (acc + spoken[j] > target) return words[j].start + ((target - acc) / spoken[j]) * (words[j].end - words[j].start);
        acc += spoken[j];
      }
      return words[words.length - 1].end;
    };
    let before = 0;
    times = tokens.map((token) => { const at = timeAt(before / quoteTotal); before += weight(token.text); return at; });
  }
  return quoteUnits(tokens).map((unit) => Math.max(0, Math.round((times[unit[0]] + c.quoteOffset) * 1000) / 1000));
}

/** "Aoi · Kota Senja, Episode 7" (empty parts left out). */
export function quoteCreditLine(config: ReelsDesignConfig): string {
  const c = resolveReelsDesign(config);
  const series = String(c.quoteSeries ?? "").trim(), episode = String(c.quoteEpisode ?? "").trim();
  const work = [series, episode ? `Episode ${episode}` : ""].filter(Boolean).join(", ");
  return [String(c.quoteCharacter ?? "").trim(), work].filter(Boolean).join(" · ");
}

// ---------------------------------------------------------------------------------------------
// Facts: when each fact shows

/**
 * Each fact's [start, end) over the clip: facts with their own seconds keep them, the others share
 * what is left evenly; the last fact runs to the end. A message when the durations do not fit.
 */
export function factTimeline(config: ReelsDesignConfig, duration: number): Array<{ start: number; end: number }> | string {
  const c = resolveReelsDesign(config);
  const facts = (Array.isArray(c.facts) ? c.facts : []) as ReelsFact[];
  if (!facts.length) return [];
  const fixed = facts.reduce((sum, fact) => sum + (fact.seconds ?? 0), 0);
  const autos = facts.filter((fact) => fact.seconds === null).length;
  const share = autos ? (duration - fixed) / autos : 0;
  if (autos && share < FACT_SECONDS.min) return `Durasi fakta tidak muat di video ${duration.toFixed(1)} detik. Kurangi durasi fakta atau jumlah fakta.`;
  const out: Array<{ start: number; end: number }> = [];
  let at = 0;
  facts.forEach((fact, index) => {
    const length = fact.seconds ?? share;
    const end = index === facts.length - 1 ? duration : Math.min(duration, at + length);
    out.push({ start: Math.round(at * 1000) / 1000, end: Math.round(end * 1000) / 1000 });
    at = end;
  });
  if (out.some((segment) => segment.end - segment.start < FACT_SECONDS.min - 1e-6)) return `Durasi fakta melebihi video ${duration.toFixed(1)} detik. Kurangi durasi fakta atau jumlah fakta.`;
  return out;
}

// ---------------------------------------------------------------------------------------------
// Animated units: one opacity ramp in and/or out, the same in the preview and in ffmpeg (fade alpha).

export interface ReelsUnitAnimation {
  /** Element id in the overlay document (`rd-unit-<n>`). */
  id: string;
  /** Opacity rises 0 → 1 over [inStart, inStart + inDuration] (a step when the duration is 0). */
  inStart: number | null;
  inDuration: number;
  /** Opacity falls 1 → 0 over [outStart, outStart + outDuration]. */
  outStart: number | null;
  outDuration: number;
}
export const unitElementId = (index: number) => `rd-unit-${index}`;

/** The units that change over time (none when the quote appears whole). */
export function reelsUnitAnimations(config: ReelsDesignConfig, duration: number): ReelsUnitAnimation[] {
  const c = resolveReelsDesign(config);
  const kind = reelsDesignKind(c);
  if (kind === "quote") {
    const times = quoteRevealTimes(c);
    return (times ?? []).map((start, index) => ({ id: unitElementId(index), inStart: start, inDuration: c.revealFade, outStart: null, outDuration: 0 }));
  }
  if (kind === "facts") {
    const timeline = factTimeline(c, duration);
    if (typeof timeline === "string" || timeline.length < 2) return [];
    // The card stays; its contents fade out before each change and the next fact fades in after it
    // (half the transition each), so two facts never overlap.
    const shortest = Math.min(...timeline.map((segment) => segment.end - segment.start));
    const half = Math.round(Math.min(c.factTransition, shortest * 0.8) * 500) / 1000;
    return timeline.map((segment, index) => ({
      id: unitElementId(index),
      inStart: index === 0 ? null : segment.start,
      inDuration: index === 0 ? 0 : half,
      outStart: index === timeline.length - 1 ? null : Math.max(0, Math.round((segment.end - half) * 1000) / 1000),
      outDuration: index === timeline.length - 1 ? 0 : half,
    }));
  }
  return [];
}

/** A unit's opacity at `time` (what ffmpeg's fade=…:alpha=1 gives that frame). */
export function unitOpacity(animation: ReelsUnitAnimation, time: number): number {
  const ramp = (start: number, length: number) => length > 0 ? Math.min(1, Math.max(0, (time - start) / length)) : time >= start ? 1 : 0;
  const rise = animation.inStart === null ? 1 : ramp(animation.inStart, animation.inDuration);
  const fall = animation.outStart === null ? 1 : 1 - ramp(animation.outStart, animation.outDuration);
  // ffmpeg multiplies the alpha by each fade in turn.
  return Math.round(rise * fall * 10000) / 10000;
}

// ---------------------------------------------------------------------------------------------
// Compare: playback

export interface ReelsMediaInfo { duration: number; isVideo: boolean; hasAudio?: boolean }
export interface ComparePlayback {
  duration: number;
  sequence: boolean;
  /** Sequence: B starts here (A's length). */
  switchAt: number;
}
/** Output length: Bersamaan = A's length (B holds its last frame); Bergantian = A then B (≤ 180 s). */
export function comparePlayback(config: ReelsDesignConfig, a: ReelsMediaInfo, b: ReelsMediaInfo | null): ComparePlayback {
  const c = resolveReelsDesign(config);
  const lengthA = Math.min(a.duration, 180);
  if (c.playbackMode !== "sequence" || !b) return { duration: lengthA, sequence: false, switchAt: lengthA };
  return { duration: Math.min(180, lengthA + b.duration), sequence: true, switchAt: lengthA };
}
/** Where each clip's media is at output time `time`, and how dark it is drawn. */
export function compareState(config: ReelsDesignConfig, playback: ComparePlayback, time: number, b: ReelsMediaInfo | null) {
  const c = resolveReelsDesign(config);
  if (!playback.sequence) return { a: Math.min(time, playback.switchAt), b: b ? Math.min(time, b.duration) : 0, dimA: 0, dimB: 0, playing: "both" as const };
  const second = time >= playback.switchAt;
  return {
    a: Math.min(time, playback.switchAt),
    b: Math.max(0, Math.min(time - playback.switchAt, b?.duration ?? 0)),
    dimA: second ? c.dimInactive : 0,
    dimB: second ? 0 : c.dimInactive,
    playing: second ? "b" as const : "a" as const,
  };
}

/** The output's length for a design: the clip (≤ 180 s), or for Compare its playback mode. */
export function reelsDesignDuration(config: ReelsDesignConfig, a: ReelsMediaInfo, b: ReelsMediaInfo | null = null): number {
  const c = resolveReelsDesign(config);
  if (reelsDesignKind(c) === "compare") return comparePlayback(c, a, b).duration;
  return Math.min(a.duration, 180);
}

// ---------------------------------------------------------------------------------------------
// Editor parts: what can be selected, moved and resized in the preview.

export interface ReelsDesignSize { key: string; label: string; min: number; max: number; step: number; unit: "px" | "%" | "×" }
export interface ReelsDesignPart {
  id: string;
  label: string;
  /** Element id in the overlay document whose box the preview measures (none: a clip frame). */
  element?: string;
  /** Measure the union of the element's children (a centred logo row) instead of the element. */
  children?: boolean;
  /** Clip frame drawn by the preview ("a" | "b"). */
  clip?: "a" | "b";
  /** Config keys moved by a drag (export px); `invertY` for keys measured from the bottom. */
  x?: string;
  y?: string;
  invertY?: boolean;
  size: ReelsDesignSize;
  /** A key that follows the size proportionally on a corner resize (a frame keeps its aspect). */
  aspectKey?: string;
  /** Bottom-edge handle that sets this key (a frame's height). */
  edge?: { key: string; label: string };
}
const sizeOf = (kind: ReelsDesignKind, key: string, label: string, step: number, unit: ReelsDesignSize["unit"] = "px"): ReelsDesignSize => {
  const f = REELS_DESIGN_FIELDS[kind].find((field) => field.key === key)!;
  return { key, label, min: f.min!, max: f.max!, step, unit };
};
export function reelsDesignParts(kind: ReelsDesignKind): ReelsDesignPart[] {
  const logo: ReelsDesignPart = { id: "logo", label: "Logo", element: "rd-logo", children: true, x: "logoX", y: "logoTop", size: sizeOf(kind, "logoHeight", "Logo", 4) };
  if (kind === "quote") {
    return [
      { id: "media", label: "Video", clip: "a", x: "boxX", y: "boxTop", size: sizeOf(kind, "boxWidth", "Video", 10), aspectKey: "boxHeight", edge: { key: "boxHeight", label: "Ubah tinggi video: tarik ke atas atau bawah" } },
      logo,
      { id: "text", label: "Kutipan", element: "rq-text", x: "textX", y: "textTop", size: sizeOf(kind, "textScale", "Kutipan", 0.05, "×") },
      { id: "footer", label: "Footer", element: "rf-footer", y: "footerBottom", invertY: true, size: sizeOf(kind, "footerHeight", "Footer", 2) },
    ];
  }
  if (kind === "compare") {
    const frame = (side: "A" | "B"): ReelsDesignPart => ({
      id: `frame${side}`, label: `Media ${side}`, clip: side === "A" ? "a" : "b", x: `frame${side}X`, y: `frame${side}Top`, size: sizeOf(kind, `frame${side}Width`, `Media ${side}`, 10),
      aspectKey: `frame${side}Height`, edge: { key: `frame${side}Height`, label: `Ubah tinggi media ${side}: tarik ke atas atau bawah` },
    });
    return [
      frame("A"), frame("B"), logo,
      { id: "headline", label: "Judul", element: "rc-headline", x: "headlineX", y: "headlineTop", size: sizeOf(kind, "headlineSize", "Judul", 2) },
      { id: "labelA", label: "Label A", element: "rc-label-a", x: "labelAX", y: "labelAY", size: sizeOf(kind, "labelSize", "Label", 2) },
      { id: "labelB", label: "Label B", element: "rc-label-b", x: "labelBX", y: "labelBY", size: sizeOf(kind, "labelSize", "Label", 2) },
      { id: "vs", label: "VS", element: "rc-vs", x: "vsX", y: "vsY", size: sizeOf(kind, "vsSize", "VS", 2) },
      { id: "caption", label: "Keterangan", element: "rc-caption", y: "captionTop", size: sizeOf(kind, "captionSize", "Keterangan", 2) },
    ];
  }
  return [
    { id: "media", label: "Video", clip: "a", x: "boxX", y: "boxTop", size: sizeOf(kind, "boxWidth", "Video", 10), aspectKey: "boxHeight", edge: { key: "boxHeight", label: "Ubah tinggi video: tarik ke atas atau bawah" } },
    logo,
    { id: "card", label: "Kartu", element: "rf-card", x: "cardX", y: "cardTop", size: sizeOf(kind, "cardScale", "Kartu", 0.05, "×") },
    { id: "footer", label: "Footer", element: "rf-footer", y: "footerBottom", invertY: true, size: sizeOf(kind, "footerHeight", "Footer", 2) },
  ];
}
