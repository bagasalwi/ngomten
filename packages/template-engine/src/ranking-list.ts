/**
 * Ranking List: one image with a header (brand logos, a big title, a subtitle line) and 2–8 stacked
 * rows. Each row has its own background still (darkened, and desaturated, on the left behind the
 * title), a title (text or an uploaded transparent logo), a two-part pill and a big outlined value
 * on the right: a score (9.6, 8/10), a rank (#1) or any short text (2,5 JT).
 *
 * Content (the cover slide's `content`):
 *   title, subtitle ("A • B • C"), valueType, score/rank options, sortMode and `rows`.
 * Style (flat `ranking*` keys in the merged slide style, so the template default and the page's
 * own style merge key by key): format (4:5 or 9:16), row gap, darken, desaturate, value look,
 * fonts, logos, colours.
 *
 * One HTML document for the editor preview, the server renderer and the client export; its script
 * fits the texts to their boxes (same steps everywhere) and reports what still does not fit
 * (`body[data-overflow]`, plus a message to the preview's parent). Browser-safe.
 */
import type { TemplateDefinition } from "./index";
import { editorialFontCss, resolveEditorialStyles } from "./editorial-style";
import { editorialFooterHtml } from "./editorial-footer";
import { escapeEditorialText as esc, formatEditorialText } from "./editorial-designs";
import { EMPTY_BRAND, brandLogos, type WorkspaceBrand } from "./brand";
import { validReelsBrandUrl } from "./reels-card";
import { imageSlotAttrs, imageSlotHead, imageSlotPlaceholder } from "./image-slots";

export const RANKING_LIST_ID = "tmpl_ranking_list_images";
export const RANKING_LIST_SLUG = "ranking-list-images";
export const RANKING_LIST_NAME = "Ranking List";

/** The bank template (one cover slide; the rows live in its content). */
export const RANKING_LIST_TEMPLATE: TemplateDefinition = {
  id: RANKING_LIST_ID,
  slug: RANKING_LIST_SLUG,
  name: RANKING_LIST_NAME,
  type: "carousel",
  renderer: "html",
  dimensions: { width: 1080, height: 1350 },
  slideTypes: {
    cover: {
      type: "cover",
      name: RANKING_LIST_NAME,
      description: "Daftar peringkat atau skor: judul besar dan 2–8 baris bergambar dengan nilai di kanan.",
      get defaultContent() { return defaultRankingContent() as unknown as Record<string, unknown>; },
      fields: [
        { key: "title", label: "Judul", type: "text", required: true },
        { key: "subtitle", label: "Subjudul (pisahkan dengan •)", type: "text" },
      ],
    },
  },
};

export type RankingFormat = "4:5" | "9:16";
export type RankingValueType = "score" | "rank" | "text" | "none";
export type RankingTitleFont = "serif" | "sans" | "condensed";
export type RankingSortMode = "manual" | "value";

export const RANKING_FORMATS: Record<RankingFormat, { width: number; height: number; maxRows: number; label: string }> = {
  "4:5": { width: 1080, height: 1350, maxRows: 6, label: "Feed 4:5" },
  "9:16": { width: 1080, height: 1920, maxRows: 8, label: "Story 9:16" },
};
export const RANKING_MIN_ROWS = 2;
export const RANKING_MAX_ROWS = 8;
export const RANKING_TEXT_LIMITS = { title: 80, subtitle: 160, subtitleParts: 6, rowTitle: 60, pill: 28, value: 12, credit: 40 } as const;
export const RANKING_VALUE_TYPES: { id: RankingValueType; label: string; hint: string }[] = [
  { id: "score", label: "Skor", hint: "Angka seperti 9.6 atau 8/10." },
  { id: "rank", label: "Peringkat", hint: "Nomor urut otomatis: #1, #2, #3." },
  { id: "text", label: "Teks", hint: "Teks singkat seperti 2,5 JT." },
  { id: "none", label: "Tanpa nilai", hint: "Judul saja, tanpa angka di kanan." },
];
export const RANKING_TITLE_FONTS: { id: RankingTitleFont; label: string; family: string; weight: number; upper: boolean; size: number }[] = [
  { id: "serif", label: "Serif", family: "Georgia,'Times New Roman',serif", weight: 700, upper: false, size: 60 },
  { id: "sans", label: "Sans", family: "Inter,Arial,sans-serif", weight: 800, upper: false, size: 54 },
  { id: "condensed", label: "Condensed", family: "'Barlow Condensed',Arial,sans-serif", weight: 800, upper: true, size: 66 },
];

export interface RankingRow {
  /** Stable key for the editor list (reorder, add, remove). */
  id: string;
  /** Background still: a content image (asset id), a video frame, or an /api/storage URL. */
  image: string;
  /** Focus point of the still (object-position, %), and zoom (1–2.5). */
  cropX: number;
  cropY: number;
  zoom: number;
  titleMode: "text" | "logo";
  title: string;
  titleFont: RankingTitleFont;
  /** Uploaded transparent title logo (/api/storage/branding/...) or a content image id. */
  titleLogo: string;
  pillLeft: string;
  pillRight: string;
  showPillLeft: boolean;
  showPillRight: boolean;
  /** As typed: "9.6", "9,6", "2,5 JT". Rank rows ignore it (the rank is the row's place). */
  value: string;
  /** Small text in the row's top-right corner ("@akun", "© Studio"). */
  credit: string;
}

export interface RankingContent {
  title: string;
  /** Parts joined with "•" ("WEEK 3 • SPRING • IMDb"). */
  subtitle: string;
  valueType: RankingValueType;
  /** Score: decimals shown (0–2), decimal separator, and the scale ("/10"; 0 = none). */
  scoreDecimals: number;
  scoreSeparator: "." | ",";
  scoreOutOf: number;
  /** Rank: "#1" or "1", the first number, and countdown order (3, 2, 1). */
  rankHash: boolean;
  rankStart: number;
  rankDescending: boolean;
  /** Manual order, or by value (high to low) for scores and texts. */
  sortMode: RankingSortMode;
  rows: RankingRow[];
}

export interface RankingStyle {
  format: RankingFormat;
  /** Space between rows, export px. */
  rowGap: number;
  /** Dark gradient on the left of each row, 0–100. */
  darken: number;
  /** Desaturation of the left part of each still, 0–100. */
  desaturate: number;
  valueStyle: "outline" | "filled";
  /** Outline thickness of the value, 1–12 (4 = the original .034em). */
  valueStroke: number;
  valueFont: "rounded" | "condensed" | "sans";
  valueColor: string;
  titleFont: "condensed" | "sans" | "rounded";
  titleUppercase: boolean;
  /** Header logos: both brand logos, the main logo, or none. */
  logos: "dual" | "mokultur" | "none";
  background: string;
  /** Subtitle, emphasis and separator colour; empty = the brand's highlight colour. */
  accent: string;
  /** Row border on/off. */
  rowBorder: boolean;
}

export const RANKING_STYLE_DEFAULTS: RankingStyle = {
  format: "4:5", rowGap: 14, darken: 70, desaturate: 45, valueStyle: "outline", valueStroke: 4, valueFont: "rounded", valueColor: "#FFFFFF",
  titleFont: "condensed", titleUppercase: true, logos: "dual", background: "#0D1528", accent: "", rowBorder: true,
};
/** The style keys (flat, prefixed) as they are stored in a slide style or the template default. */
export const RANKING_STYLE_KEYS: Record<keyof RankingStyle, string> = {
  format: "rankingFormat", rowGap: "rankingRowGap", darken: "rankingDarken", desaturate: "rankingDesaturate", valueStyle: "rankingValueStyle",
  valueStroke: "rankingValueStroke", valueFont: "rankingValueFont", valueColor: "rankingValueColor", titleFont: "rankingTitleFont", titleUppercase: "rankingTitleUppercase",
  logos: "rankingLogos", background: "rankingBackground", accent: "rankingAccent", rowBorder: "rankingRowBorder",
};

const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const str = (value: unknown, max: number) => (typeof value === "string" ? value : value === undefined || value === null ? "" : String(value)).slice(0, max);
const pick = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? value as T : fallback);

let rowCounter = 0;
/** A new row id (editor side; stored rows keep theirs). */
export function rankingRowId(): string {
  rowCounter = (rowCounter + 1) % 1e6;
  return `row_${Date.now().toString(36)}${rowCounter.toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export function newRankingRow(partial: Partial<RankingRow> = {}): RankingRow {
  return {
    id: rankingRowId(), image: "", cropX: 50, cropY: 50, zoom: 1, titleMode: "text", title: "", titleFont: "serif", titleLogo: "",
    pillLeft: "", pillRight: "", showPillLeft: true, showPillRight: true, value: "", credit: "", ...partial,
  };
}

const SAMPLE_ROWS: Array<Partial<RankingRow>> = [
  { title: "Judul Pertama", pillLeft: "SEASON 1", pillRight: "Episode 1", value: "9.6" },
  { title: "Judul Kedua", pillLeft: "SEASON 2", pillRight: "Episode 3", value: "9.4" },
  { title: "Judul Ketiga", pillLeft: "SEASON 1", pillRight: "Episode 3", value: "9.0" },
  { title: "Judul Keempat", pillLeft: "SEASON 2", pillRight: "Episode 2", value: "8.8" },
  { title: "Judul Kelima", pillLeft: "SEASON 1", pillRight: "Episode 5", value: "8.5" },
  { title: "Judul Keenam", pillLeft: "SEASON 3", pillRight: "Episode 4", value: "8.3" },
  { title: "Judul Ketujuh", pillLeft: "SEASON 1", pillRight: "Episode 2", value: "8.1" },
  { title: "Judul Kedelapan", pillLeft: "SEASON 1", pillRight: "Episode 6", value: "7.9" },
];

/**
 * A new list: the reference's "weekly rating" with four rows, or one row per given image (2–6),
 * each with a sample title, pill and score. Row ids are fixed ("row-1"…) so defaults are stable.
 */
export function defaultRankingContent(imageIds: string[] = []): RankingContent {
  const count = Math.min(RANKING_FORMATS["4:5"].maxRows, Math.max(4, imageIds.length));
  return {
    title: "WEEKLY ANIME RATING",
    subtitle: "WEEK 1 • SEASON • TANGGAL • SUMBER",
    valueType: "score", scoreDecimals: 1, scoreSeparator: ".", scoreOutOf: 0,
    rankHash: true, rankStart: 1, rankDescending: false, sortMode: "manual",
    rows: SAMPLE_ROWS.slice(0, count).map((row, index) => ({ ...newRankingRow(row), id: `row-${index + 1}`, image: imageIds[index] || "" })),
  };
}

function normalizeRow(input: unknown, index: number): RankingRow {
  const r = (input && typeof input === "object" ? input : {}) as Record<string, any>;
  return {
    id: typeof r.id === "string" && r.id ? r.id.slice(0, 40) : `row-${index + 1}`,
    image: str(r.image, 300),
    cropX: clamp(r.cropX, 0, 100, 50),
    cropY: clamp(r.cropY, 0, 100, 50),
    zoom: clamp(r.zoom, 1, 2.5, 1),
    titleMode: r.titleMode === "logo" ? "logo" : "text",
    title: str(r.title, RANKING_TEXT_LIMITS.rowTitle),
    titleFont: pick(r.titleFont, ["serif", "sans", "condensed"] as const, "serif"),
    titleLogo: str(r.titleLogo, 300),
    pillLeft: str(r.pillLeft, RANKING_TEXT_LIMITS.pill),
    pillRight: str(r.pillRight, RANKING_TEXT_LIMITS.pill),
    showPillLeft: r.showPillLeft !== false,
    showPillRight: r.showPillRight !== false,
    value: str(r.value, RANKING_TEXT_LIMITS.value),
    credit: str(r.credit, RANKING_TEXT_LIMITS.credit),
  };
}

/** Any stored content (or another template's) as a complete, clamped ranking list. */
export function normalizeRankingContent(input: unknown): RankingContent {
  const c = (input && typeof input === "object" ? input : {}) as Record<string, any>;
  const base = defaultRankingContent();
  const rows = Array.isArray(c.rows) ? c.rows.slice(0, RANKING_MAX_ROWS).map(normalizeRow) : base.rows.map((row, index) => (index === 0 && typeof c.image === "string" ? { ...row, image: c.image } : row));
  return {
    title: typeof c.title === "string" ? c.title.slice(0, RANKING_TEXT_LIMITS.title) : base.title,
    subtitle: typeof c.subtitle === "string" ? c.subtitle.slice(0, RANKING_TEXT_LIMITS.subtitle) : base.subtitle,
    valueType: pick(c.valueType, ["score", "rank", "text", "none"] as const, "score"),
    scoreDecimals: Math.round(clamp(c.scoreDecimals, 0, 2, 1)),
    scoreSeparator: c.scoreSeparator === "," ? "," : ".",
    scoreOutOf: Math.round(clamp(c.scoreOutOf, 0, 1000, 0)),
    rankHash: c.rankHash !== false,
    rankStart: Math.round(clamp(c.rankStart, 1, 999, 1)),
    rankDescending: c.rankDescending === true,
    sortMode: c.sortMode === "value" ? "value" : "manual",
    rows,
  };
}

/** The ranking style from a merged slide style; `brand` gives the accent default. */
export function resolveRankingStyle(style: Record<string, any> | undefined, brand: WorkspaceBrand = EMPTY_BRAND): RankingStyle & { accentColor: string } {
  const s = style || {};
  const k = RANKING_STYLE_KEYS;
  const d = RANKING_STYLE_DEFAULTS;
  const accent = typeof s[k.accent] === "string" && HEX.test(s[k.accent]) ? s[k.accent].toUpperCase() : "";
  return {
    format: s[k.format] === "9:16" ? "9:16" : "4:5",
    rowGap: Math.round(clamp(s[k.rowGap], 0, 48, d.rowGap)),
    darken: Math.round(clamp(s[k.darken], 0, 100, d.darken)),
    desaturate: Math.round(clamp(s[k.desaturate], 0, 100, d.desaturate)),
    valueStyle: s[k.valueStyle] === "filled" ? "filled" : "outline",
    valueStroke: Math.round(clamp(s[k.valueStroke], 1, 12, d.valueStroke) * 2) / 2,
    valueFont: pick(s[k.valueFont], ["rounded", "condensed", "sans"] as const, d.valueFont),
    valueColor: typeof s[k.valueColor] === "string" && HEX.test(s[k.valueColor]) ? s[k.valueColor].toUpperCase() : d.valueColor,
    titleFont: pick(s[k.titleFont], ["condensed", "sans", "rounded"] as const, d.titleFont),
    titleUppercase: s[k.titleUppercase] !== false,
    logos: pick(s[k.logos], ["dual", "mokultur", "none"] as const, d.logos),
    background: typeof s[k.background] === "string" && HEX.test(s[k.background]) ? s[k.background].toUpperCase() : d.background,
    accent,
    rowBorder: s[k.rowBorder] !== false,
    accentColor: accent || (HEX.test(brand.highlight) ? brand.highlight.toUpperCase() : "#F1FF32"),
  };
}

/** Problems in stored ranking style keys (slide PATCH and template defaults), or null. */
export function validateRankingStyle(style: Record<string, any> | undefined): string | null {
  const s = style || {};
  const k = RANKING_STYLE_KEYS;
  if (s[k.format] !== undefined && !["4:5", "9:16"].includes(s[k.format])) return "Format Ranking List harus 4:5 atau 9:16.";
  for (const [key, min, max] of [[k.rowGap, 0, 48], [k.darken, 0, 100], [k.desaturate, 0, 100], [k.valueStroke, 1, 12]] as const) {
    if (s[key] !== undefined && (!Number.isFinite(Number(s[key])) || Number(s[key]) < min || Number(s[key]) > max)) return `${key} harus antara ${min} dan ${max}.`;
  }
  for (const key of [k.valueColor, k.background, k.accent]) {
    if (s[key] !== undefined && s[key] !== "" && (typeof s[key] !== "string" || !HEX.test(s[key]))) return `${key} harus warna hex.`;
  }
  if (s[k.valueStyle] !== undefined && !["outline", "filled"].includes(s[k.valueStyle])) return "Gaya nilai tidak valid.";
  if (s[k.valueFont] !== undefined && !["rounded", "condensed", "sans"].includes(s[k.valueFont])) return "Font nilai tidak valid.";
  if (s[k.titleFont] !== undefined && !["condensed", "sans", "rounded"].includes(s[k.titleFont])) return "Font judul tidak valid.";
  if (s[k.logos] !== undefined && !["dual", "mokultur", "none"].includes(s[k.logos])) return "Pilihan logo tidak valid.";
  for (const key of [k.titleUppercase, k.rowBorder]) if (s[key] !== undefined && typeof s[key] !== "boolean") return `${key} harus boolean.`;
  return null;
}

/** Canvas size of a ranking list in this style. */
export function rankingCanvasSize(style: Record<string, any> | undefined): { width: number; height: number } {
  const { width, height } = RANKING_FORMATS[resolveRankingStyle(style).format];
  return { width, height };
}

// ---------------------------------------------------------------------------------------------
// Values

/** The number in a value ("9,6" → 9.6, "2,5 JT" → 2.5, "#3" → 3), or null. */
export function parseRankingNumber(value: unknown): number | null {
  const match = /-?\d+(?:[.,]\d+)?/.exec(String(value ?? "").replace(/\s+/g, ""));
  if (!match) return null;
  const n = Number(match[0].replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export interface RankingValueParts { prefix: string; main: string; suffix: string }

/** What a row shows on the right, in display position `place` (0-based) of `count` rows. */
export function formatRankingValue(content: RankingContent, row: RankingRow, place: number, count: number): RankingValueParts {
  if (content.valueType === "none") return { prefix: "", main: "", suffix: "" };
  if (content.valueType === "rank") {
    const rank = content.rankStart + (content.rankDescending ? count - 1 - place : place);
    return { prefix: content.rankHash ? "#" : "", main: String(rank), suffix: "" };
  }
  if (content.valueType === "text") return { prefix: "", main: row.value.trim(), suffix: "" };
  const n = parseRankingNumber(row.value);
  if (n === null) return { prefix: "", main: row.value.trim(), suffix: "" };
  // Half up as editors expect (8.95 → 9.0), not the binary float's 8.949999…
  const factor = 10 ** content.scoreDecimals;
  const rounded = Math.sign(n) * Math.round((Math.abs(n) + Number.EPSILON * 8) * factor) / factor;
  const main = rounded.toFixed(content.scoreDecimals).replace(".", content.scoreSeparator);
  return { prefix: "", main, suffix: content.scoreOutOf ? `/${content.scoreOutOf}` : "" };
}

/** Rows in display order: as stored, or by value high to low (stable; rows without a number last). */
export function orderedRankingRows(content: RankingContent): Array<RankingRow & { index: number }> {
  const rows = content.rows.map((row, index) => ({ ...row, index }));
  if (content.sortMode !== "value" || (content.valueType !== "score" && content.valueType !== "text")) return rows;
  const key = (row: RankingRow) => parseRankingNumber(row.value);
  return [...rows].sort((a, b) => {
    const x = key(a), y = key(b);
    if (x === null && y === null) return a.index - b.index;
    if (x === null) return 1;
    if (y === null) return -1;
    return y - x || a.index - b.index;
  });
}

// ---------------------------------------------------------------------------------------------
// Validation

/** Structural checks for stored content (slide PATCH): limits and references. Indonesian, or null. */
export function validateRankingContent(input: unknown): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Isi Ranking List tidak valid.";
  const c = input as Record<string, any>;
  if (c.rows !== undefined && !Array.isArray(c.rows)) return "Baris Ranking List harus berupa daftar.";
  const rows: any[] = Array.isArray(c.rows) ? c.rows : [];
  if (rows.length > RANKING_MAX_ROWS) return `Ranking List memuat maksimal ${RANKING_MAX_ROWS} baris.`;
  if (typeof c.title === "string" && c.title.length > RANKING_TEXT_LIMITS.title) return `Judul maksimal ${RANKING_TEXT_LIMITS.title} karakter.`;
  if (typeof c.subtitle === "string" && c.subtitle.length > RANKING_TEXT_LIMITS.subtitle) return `Subjudul maksimal ${RANKING_TEXT_LIMITS.subtitle} karakter.`;
  if (c.valueType !== undefined && !["score", "rank", "text", "none"].includes(c.valueType)) return "Jenis nilai tidak valid.";
  for (const [index, row] of rows.entries()) {
    const n = index + 1;
    if (!row || typeof row !== "object" || Array.isArray(row)) return `Baris ${n} tidak valid.`;
    const limits: Array<[string, number, string]> = [["title", RANKING_TEXT_LIMITS.rowTitle, "Judul"], ["pillLeft", RANKING_TEXT_LIMITS.pill, "Label kiri"], ["pillRight", RANKING_TEXT_LIMITS.pill, "Label kanan"], ["value", RANKING_TEXT_LIMITS.value, "Nilai"], ["credit", RANKING_TEXT_LIMITS.credit, "Kredit"]];
    for (const [key, max, label] of limits) {
      if (row[key] !== undefined && typeof row[key] !== "string") return `${label} baris ${n} harus teks.`;
      if (typeof row[key] === "string" && row[key].length > max) return `${label} baris ${n} maksimal ${max} karakter.`;
    }
    for (const key of ["image", "titleLogo"]) {
      const value = row[key];
      if (value === undefined || value === "") continue;
      if (typeof value !== "string" || value.length > 300 || value.includes("..")) return `Gambar baris ${n} tidak valid.`;
      // A content image (asset id) or a Mokusocial file; logos also from the branding upload.
      const ok = /^[A-Za-z0-9_-]+$/.test(value) || /^\/api\/storage\/[A-Za-z0-9_./-]+$/.test(value);
      if (!ok) return `Gambar baris ${n} harus gambar dari konten ini atau unggahan Mokusocial.`;
      if (key === "titleLogo" && value.startsWith("/api/storage/") && !validReelsBrandUrl(value)) return `Logo judul baris ${n} harus diunggah lewat Mokusocial.`;
    }
  }
  return null;
}

/**
 * What blocks a render (shown in the editor, checked again by both renderers): too few or too many
 * rows for the format, a score that is not a number, an empty title. Indonesian, or null.
 */
export function rankingContentIssue(contentInput: unknown, styleInput?: Record<string, any>): string | null {
  const content = normalizeRankingContent(contentInput);
  const style = resolveRankingStyle(styleInput);
  const format = RANKING_FORMATS[style.format];
  const count = content.rows.length;
  if (count < RANKING_MIN_ROWS) return `Tambahkan minimal ${RANKING_MIN_ROWS} baris.`;
  if (count > format.maxRows) return `Format ${style.format} memuat maksimal ${format.maxRows} baris. Hapus ${count - format.maxRows} baris atau pilih format 9:16.`;
  // Rows are named by their place in the image ("baris 2"), as the editor lists them.
  for (const [place, row] of orderedRankingRows(content).entries()) {
    const n = place + 1;
    if (row.titleMode === "logo" ? !row.titleLogo : !row.title.trim()) return row.titleMode === "logo" ? `Unggah logo judul untuk baris ${n} atau pakai judul teks.` : `Isi judul baris ${n}.`;
    if (content.valueType === "score" && parseRankingNumber(row.value) === null) return `Nilai baris ${n} harus angka, misalnya 9.6.`;
    if (content.valueType === "score" && content.scoreOutOf && (parseRankingNumber(row.value) ?? 0) > content.scoreOutOf) return `Nilai baris ${n} melebihi skala /${content.scoreOutOf}.`;
    if (content.valueType === "text" && !row.value.trim()) return `Isi nilai baris ${n}.`;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Layout (export px)

export interface RankingRect { top: number; height: number }
export interface RankingLayout {
  width: number;
  height: number;
  logos: RankingRect | null;
  title: RankingRect;
  subtitle: RankingRect | null;
  rows: RankingRect[];
  /** The footer box under the rows, or null without a footer. */
  footer: RankingRect | null;
  /** Row inset from the canvas sides. */
  side: number;
  /** Size factor for the row parts (title, pill, credit): 1 at the reference's four 4:5 rows. */
  rowScale: number;
}

const HEADER: Record<RankingFormat, { top: number; logo: number; title: number; subtitle: number; gap: number; after: number; bottom: number; footerGap: number }> = {
  "4:5": { top: 56, logo: 46, title: 104, subtitle: 30, gap: 10, after: 16, bottom: 46, footerGap: 18 },
  "9:16": { top: 90, logo: 52, title: 118, subtitle: 34, gap: 14, after: 26, bottom: 70, footerGap: 30 },
};

const shadeRgb = (hex: string): [number, number, number] => {
  const h = HEX.test(hex) ? hex.slice(1) : "0D1528";
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};

/** Footer row height per format, export px at 100% scale. */
const RANKING_FOOTER_HEIGHT: Record<RankingFormat, number> = { "4:5": 34, "9:16": 40 };

/** Header boxes and row boxes: rows share the space under the header evenly, `rowGap` apart. */
export function rankingLayout(count: number, style: Pick<RankingStyle, "format" | "rowGap">, parts: { logos: boolean; subtitle: boolean; footer?: number }): RankingLayout {
  const f = RANKING_FORMATS[style.format];
  const h = HEADER[style.format];
  let y = h.top;
  const logos = parts.logos ? { top: y, height: h.logo } : null;
  if (logos) y += h.logo + h.gap;
  const title = { top: y, height: h.title };
  y += h.title;
  const subtitle = parts.subtitle ? { top: y, height: h.subtitle } : null;
  if (subtitle) y += h.subtitle;
  y += h.after;
  const n = Math.max(1, count);
  // A footer (export px tall) sits in the bottom margin, which grows to hold it.
  const footerHeight = Math.max(0, parts.footer || 0);
  const bottom = footerHeight ? footerHeight + h.footerGap * 2 : h.bottom;
  const footer = footerHeight ? { top: f.height - h.footerGap - footerHeight, height: footerHeight } : null;
  const rowHeight = (f.height - y - bottom - style.rowGap * (n - 1)) / n;
  const rows = Array.from({ length: count }, (_, i) => ({ top: y + i * (rowHeight + style.rowGap), height: rowHeight }));
  return { width: f.width, height: f.height, logos, title, subtitle, rows, footer, side: 34, rowScale: Math.min(1.2, Math.max(0.62, rowHeight / 250)) };
}

/** The subtitle's parts ("A • B | C" or one per line). */
export function rankingSubtitleParts(subtitle: string): string[] {
  return subtitle.split(/\s*(?:•|\||\n)\s*/).map((part) => part.trim()).filter(Boolean).slice(0, RANKING_TEXT_LIMITS.subtitleParts);
}

// ---------------------------------------------------------------------------------------------
// HTML

export interface RankingListInput {
  content: Record<string, any>;
  style?: Record<string, any>;
  /** Resolved URL per stored row (content.rows order): background stills and title logos. */
  rowImages?: Array<string | undefined>;
  rowLogos?: Array<string | undefined>;
  brand?: WorkspaceBrand;
  logoUrl?: string;
  logoAltUrl?: string;
  /** The brand's social footer image and a pre-resolved custom footer (editorialFooterHtml). */
  footerUrl?: string;
  customFooterUrl?: string;
  /** Origin of /fonts-cors/google/ (editorialFontCss); renderers pass RENDER_ASSET_ORIGIN. */
  fontOrigin?: string;
  /**
   * Editor preview only: marks the image slots (`rows.<stored index>.still` on each row,
   * `rows.<stored index>.logo` on a logo title) and shows a placeholder in the empty ones (see
   * image-slots.ts). Renders and exports leave it off, so their HTML stays the same.
   */
  imageSlots?: boolean;
}

/** The image slot ids of a stored row: its background still and its title logo. */
export const rankingSlotId = (index: number, part: "still" | "logo") => `rows.${index}.${part}`;
/** The stored row index and part of a ranking slot id, or null. */
export function parseRankingSlot(slot: string): { index: number; part: "still" | "logo" } | null {
  const match = /^rows\.(\d{1,2})\.(still|logo)$/.exec(slot);
  return match ? { index: Number(match[1]), part: match[2] as "still" | "logo" } : null;
}

/** The layout-issue message type a ranking document posts to its parent (the editor preview). */
export const RANKING_LAYOUT_MESSAGE = "mokusocial:layout-issue";

const cq = (px: number) => `${Math.round((px / 10.8) * 10000) / 10000}cqw`;
const rgb = (hex: string) => `${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)}`;
const VALUE_FONTS = { rounded: "400 1em/1 'Lilita One',Arial,sans-serif", condensed: "800 1em/1 'Barlow Condensed',Arial,sans-serif", sans: "900 1em/1 Inter,Arial,sans-serif" };
const HEADER_FONTS = { condensed: "800 1em/1 'Barlow Condensed',Arial,sans-serif", sans: "900 1em/1 Inter,Arial,sans-serif", rounded: "400 1em/1 'Lilita One',Arial,sans-serif" };
const INSTAGRAM = '<svg viewBox="0 0 24 24" width="1.15em" height="1.15em" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none"/></svg>';

/**
 * Fits every [data-fit] box (font size between data-fit-min and data-fit-max export px, largest
 * that fits; boxes with the same data-fit-group share the smallest). A box fits when nothing in it
 * (or in its [data-fit-part] children) is wider than it and, unless it is one line
 * ([data-fit-line]), its first child is not taller than it: the boxes' own scroll height also
 * counts glyphs above and below a tight line height, which never clip. Then lists the boxes that do
 * not fit even at their minimum (data-fit-label) in body[data-overflow] and posts that to the
 * parent window. Marks body[data-layout-ready] when done, like the other adaptive designs.
 */
function fitScript(): string {
  return `<script>(()=>{const done=()=>{document.body.dataset.layoutReady="true"};(async()=>{const issues=[];try{void document.body.offsetHeight;await Promise.all(["400 10px 'Lilita One'","800 10px 'Barlow Condensed'","900 10px Inter","600 10px Inter"].map(f=>document.fonts.load(f).catch(()=>[])));await document.fonts.ready;const main=document.querySelector("main");for(let i=0;i<30&&main&&main.clientWidth===0;i++)await new Promise(r=>requestAnimationFrame(()=>r()));const scale=(main&&main.clientWidth||1080)/1080;const boxes=Array.from(document.querySelectorAll("[data-fit]"));const fits=el=>{for(const p of [el,...el.querySelectorAll("[data-fit-part]")])if(p.scrollWidth>p.clientWidth+1)return false;if(el.hasAttribute("data-fit-line"))return true;const inner=el.firstElementChild;return !inner||inner.getBoundingClientRect().height<=el.getBoundingClientRect().height+.5};const set=(el,size)=>{el.style.fontSize=(size*scale)+"px"};const best=new Map();for(const el of boxes){const max=Number(el.dataset.fitMax),min=Number(el.dataset.fitMin);set(el,max);if(fits(el)){best.set(el,max);continue}let lo=min,hi=max,ok=min;while(hi-lo>.25){const mid=(lo+hi)/2;set(el,mid);if(fits(el)){ok=mid;lo=mid}else hi=mid}best.set(el,Math.floor(ok*4)/4)}const groups=new Map();for(const el of boxes){const g=el.dataset.fitGroup;if(g)groups.set(g,Math.min(groups.get(g)??Infinity,best.get(el)))}for(const el of boxes){const g=el.dataset.fitGroup;set(el,g?groups.get(g):best.get(el))}for(const el of boxes){if(!fits(el)&&el.dataset.fitLabel&&!issues.includes(el.dataset.fitLabel))issues.push(el.dataset.fitLabel)}}catch(error){console.warn("Ranking layout failed",error)}finally{if(issues.length)document.body.dataset.overflow=issues.join(" ");else delete document.body.dataset.overflow;try{if(parent!==window)parent.postMessage({type:"${RANKING_LAYOUT_MESSAGE}",design:"ranking-list",issue:issues.join(" ")},"*")}catch{}done()}})()})();</script>`;
}

export function renderRankingListHtml(input: RankingListInput): string {
  const brand = input.brand || EMPTY_BRAND;
  const content = normalizeRankingContent(input.content);
  const style = resolveRankingStyle(input.style, brand);
  const rows = orderedRankingRows(content);
  const logos = style.logos === "none" ? [] : brandLogos({ brand, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, style.logos);
  const subtitleParts = rankingSubtitleParts(content.subtitle);
  // Footer: the same choices as every image design (socials, logo, text, upload, none), from the
  // editorial footer keys in the same page style. Its height is the format's footer row × scale.
  const footerStyle = resolveEditorialStyles(input.style, "ranking-list");
  const footerBase = RANKING_FOOTER_HEIGHT[style.format];
  const footerInner = editorialFooterHtml(footerStyle, { brand, footerUrl: input.footerUrl, logoUrl: input.logoUrl, customFooterUrl: input.customFooterUrl }, (footerBase / 10.8), "#FFFFFF");
  const footerPx = footerInner ? footerBase * footerStyle.footerScale * (footerStyle.footerType === "logo-single" ? 1.6 : 1) : 0;
  const layout = rankingLayout(rows.length, style, { logos: logos.length > 0, subtitle: subtitleParts.length > 0, footer: footerPx });
  // The brand's socials footer image is drawn for light pages (dark icons); on a dark page it is
  // shown white. Logos and uploaded footers keep their own colours.
  const [br, bg, bb] = shadeRgb(style.background);
  const darkPage = (0.2126 * br + 0.7152 * bg + 0.0722 * bb) / 255 < 0.5;
  const invertFooter = darkPage && footerStyle.footerType === "official-socials" && Boolean(input.footerUrl);
  const s = layout.rowScale;
  const nine = style.format === "9:16";
  const accent = style.accentColor;
  const shade = rgb(style.background);
  const d = style.darken / 100;
  const titleMax = nine ? 104 : 92;
  const hasValue = content.valueType !== "none";
  const rowWidth = layout.width - layout.side * 2;
  const padLeft = 54, padRight = 60;
  const leftWidth = hasValue ? 340 : rowWidth - padLeft * 2;
  const valueWidth = 380;
  const slots = input.imageSlots === true;
  // Editor placeholder for an empty still: between the title column and the value.
  const phLeft = hasValue ? padLeft + leftWidth + 18 : rowWidth - 370;
  const phWidth = hasValue ? rowWidth - phLeft - padRight - 250 : 340;

  const header = [
    layout.logos ? `<div class="rl-logos" style="top:${cq(layout.logos.top)};height:${cq(layout.logos.height)}">${logos.map((logo, i) => `${i ? '<span class="rl-spark" aria-hidden="true"></span>' : ""}<img src="${esc(logo.src)}" alt="${esc(logo.alt)}">`).join("")}</div>` : "",
    `<h1 class="rl-title" data-fit data-fit-max="${titleMax}" data-fit-min="40" data-fit-label="Judul terlalu panjang. Persingkat judulnya." style="top:${cq(layout.title.top)};height:${cq(layout.title.height)};font-size:${cq(titleMax)}"><span>${formatEditorialText(content.title)}</span></h1>`,
    layout.subtitle ? `<div class="rl-sub" data-fit data-fit-line data-fit-max="${nine ? 30 : 25}" data-fit-min="14" data-fit-label="Subjudul terlalu panjang. Kurangi bagian atau persingkat teksnya." style="top:${cq(layout.subtitle.top)};height:${cq(layout.subtitle.height)};font-size:${cq(nine ? 30 : 25)}">${subtitleParts.map((part, i) => `${i ? '<i aria-hidden="true">•</i>' : ""}<span>${esc(part)}</span>`).join("")}</div>` : "",
  ].join("");

  const rowHtml = rows.map((row, place) => {
    const box = layout.rows[place];
    const n = place + 1;
    const pad = box.height * 0.12;
    const image = input.rowImages?.[row.index] || "";
    const logo = row.titleMode === "logo" ? input.rowLogos?.[row.index] || "" : "";
    const pills = [row.showPillLeft && row.pillLeft.trim() ? { cls: "a", text: row.pillLeft.trim() } : null, row.showPillRight && row.pillRight.trim() ? { cls: "b", text: row.pillRight.trim() } : null].filter(Boolean) as { cls: string; text: string }[];
    const pillHeight = Math.max(26, 36 * s);
    const innerGap = Math.max(8, box.height * 0.06);
    const nameHeight = box.height - pad * 2 - (pills.length ? pillHeight + innerGap : 0);
    const font = RANKING_TITLE_FONTS.find((f) => f.id === row.titleFont) || RANKING_TITLE_FONTS[0];
    const nameMax = Math.round(font.size * s);
    const position = `${row.cropX}% ${row.cropY}%`;
    const img = (cls: string) => `<img class="${cls}" src="${esc(image)}" alt="" style="object-position:${position};transform-origin:${position};transform:scale(${row.zoom})">`;
    const media = image
      ? `${img("rl-img")}${style.desaturate > 0 ? img("rl-img rl-mono") : ""}`
      : '<div class="rl-empty"></div>';
    const logoHeight = cq(Math.min(nameHeight, box.height * 0.42));
    const logoSlot = imageSlotAttrs(slots, { id: rankingSlotId(row.index, "logo"), label: `Logo baris ${n}`, kind: "logo", empty: !logo });
    const title = row.titleMode === "logo"
      ? (logo ? `<div class="rl-name rl-name--logo"${logoSlot} style="height:${logoHeight}"><img src="${esc(logo)}" alt="${esc(row.title || `Logo baris ${n}`)}"></div>`
        : slots ? `<div class="rl-name rl-name--logo"${logoSlot} style="height:${logoHeight};position:relative">${imageSlotPlaceholder(slots, "inset:0")}</div>` : "")
      : `<div class="rl-name" data-fit data-fit-max="${nameMax}" data-fit-min="${Math.min(nameMax, 22)}" data-fit-label="Judul baris ${n} terlalu panjang. Persingkat atau pakai logo judul." style="max-height:${cq(nameHeight)};font-size:${cq(nameMax)};font-family:${font.family};font-weight:${font.weight};${font.upper ? "text-transform:uppercase;" : ""}"><span>${esc(row.title)}</span></div>`;
    const pillMax = Math.round(19 * s * 4) / 4;
    const pill = pills.length
      ? `<div class="rl-pill${pills.length === 1 ? " rl-pill--one" : ""}" data-fit data-fit-line data-fit-group="pill" data-fit-max="${pillMax}" data-fit-min="${Math.min(pillMax, 13)}" data-fit-label="Label pil baris ${n} terlalu panjang. Persingkat teksnya." style="height:${cq(pillHeight)};font-size:${cq(pillMax)};border-width:${cq(Math.max(2, 2.5 * s))}">${pills.map((p) => `<span class="${p.cls}" data-fit-part>${esc(p.text)}</span>`).join("")}</div>`
      : "";
    const value = formatRankingValue(content, row, place, rows.length);
    const valueMax = Math.round(Math.min(box.height * 0.62, 176));
    const valueHtml = hasValue && value.main
      ? `<div class="rl-value" data-fit data-fit-line data-fit-group="value" data-fit-max="${valueMax}" data-fit-min="${Math.min(valueMax, 40)}" data-fit-label="Nilai baris ${n} terlalu panjang. Persingkat teksnya." style="right:${cq(padRight)};width:${cq(valueWidth)};height:${cq(box.height * 0.86)};top:${cq(box.height * 0.07)};font-size:${cq(valueMax)}"><span>${value.prefix ? `<small class="rl-pre">${esc(value.prefix)}</small>` : ""}${esc(value.main)}${value.suffix ? `<small class="rl-suf">${esc(value.suffix)}</small>` : ""}</span></div>`
      : "";
    const creditText = row.credit.trim();
    const creditSize = Math.max(13, 16 * s);
    const credit = creditText
      ? `<div class="rl-credit" data-fit data-fit-line data-fit-max="${creditSize}" data-fit-min="11" data-fit-label="Kredit baris ${n} terlalu panjang." style="top:${cq(Math.max(10, box.height * 0.09))};right:${cq(30)};height:${cq(creditSize * 1.4)};font-size:${cq(creditSize)}">${creditText.startsWith("@") ? INSTAGRAM : ""}<span>${esc(creditText)}</span></div>`
      : "";
    const stillSlot = imageSlotAttrs(slots, { id: rankingSlotId(row.index, "still"), label: `Gambar baris ${n}`, empty: !image });
    const placeholder = image ? "" : imageSlotPlaceholder(slots, `left:${cq(phLeft)};width:${cq(phWidth)};top:50%;transform:translateY(-50%)`);
    return `<section class="rl-row" data-row="${n}"${stillSlot} style="top:${cq(box.top)};height:${cq(box.height)}">
      <div class="rl-media">${media}</div><div class="rl-shade"></div>${placeholder}
      <div class="rl-left" style="left:${cq(padLeft)};width:${cq(leftWidth)};top:${cq(pad)};bottom:${cq(pad)};gap:${cq(innerGap)}">${title}${pill}</div>
      ${valueHtml}${credit}</section>`;
  }).join("");

  // Written like the original ".034em" (no leading zero) so the default output stays the same.
  const strokeEm = String(Math.round(style.valueStroke * 0.0085 * 10000) / 10000).replace(/^0\./, ".");
  const valueFill = style.valueStyle === "outline"
    ? `color:transparent;-webkit-text-stroke:${strokeEm}em ${style.valueColor};paint-order:stroke fill`
    : `color:${style.valueColor};text-shadow:0 .03em .12em rgba(0,0,0,.45)`;
  const maskStart = Math.round(28 + (1 - style.desaturate / 100) * 6);
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${editorialFontCss(input.fontOrigin)}*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:Inter,Arial,sans-serif;background:${style.background}}
  main{position:relative;width:100%;aspect-ratio:${layout.width}/${layout.height};overflow:hidden;color:#fff;background:radial-gradient(120% 60% at 50% 0%,rgba(255,255,255,.07),rgba(255,255,255,0) 70%),linear-gradient(180deg,rgba(0,0,0,0) 40%,rgba(0,0,0,.35)),${style.background}}
  .rl-logos{position:absolute;left:0;right:0;display:flex;align-items:center;justify-content:center;gap:${cq(22)}}
  .rl-logos img{height:100%;max-width:${cq(300)};object-fit:contain;display:block}
  .rl-spark{flex:none;width:${cq(16)};height:${cq(16)};background:${accent};clip-path:polygon(50% 0,61% 38%,100% 50%,61% 62%,50% 100%,39% 62%,0 50%,39% 38%)}
  .rl-title{position:absolute;left:${cq(40)};right:${cq(40)};margin:0;display:flex;align-items:center;justify-content:center;text-align:center;font:${HEADER_FONTS[style.titleFont]};font-size:${cq(titleMax)};line-height:1;letter-spacing:.005em;${style.titleUppercase ? "text-transform:uppercase;" : ""}overflow:hidden}
  .rl-title span{display:block;max-width:100%}.rl-title strong{color:${accent};font-weight:inherit}.rl-title em{font-style:italic}
  .rl-sub{position:absolute;left:${cq(40)};right:${cq(40)};display:flex;align-items:center;justify-content:center;gap:.64em;font-weight:800;font-style:italic;line-height:1;color:${accent};white-space:nowrap;overflow:hidden;letter-spacing:.012em}
  .rl-sub i{font-style:normal}
  .rl-row{position:absolute;left:${cq(layout.side)};right:${cq(layout.side)};overflow:hidden;border-radius:${cq(20)};background:#141C30;${style.rowBorder ? `border:${cq(2.5)} solid rgba(235,240,255,.82);` : ""}isolation:isolate}
  .rl-media{position:absolute;inset:0;overflow:hidden}
  .rl-img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
  .rl-mono{filter:saturate(${(1 - style.desaturate / 100).toFixed(2)});-webkit-mask-image:linear-gradient(90deg,#000 0%,#000 ${maskStart}%,transparent 66%);mask-image:linear-gradient(90deg,#000 0%,#000 ${maskStart}%,transparent 66%)}
  .rl-empty{position:absolute;inset:0;background:linear-gradient(115deg,#1B2A47 0%,#25406A 55%,#3D5C65 100%)}
  .rl-shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(${shade},${Math.min(0.97, d * 1.2).toFixed(3)}) 0%,rgba(${shade},${(d * 0.95).toFixed(3)}) 30%,rgba(${shade},${(d * 0.15).toFixed(3)}) 60%,rgba(${shade},${(d * 0.4).toFixed(3)}) 100%)}
  .rl-left{position:absolute;display:flex;flex-direction:column;align-items:center;justify-content:center}
  .rl-name{width:100%;flex:none;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.02;color:#fff;text-shadow:0 .03em .16em rgba(0,0,0,.55);overflow:hidden}
  .rl-name span{display:block;max-width:100%}
  .rl-name--logo img{max-width:100%;max-height:100%;object-fit:contain;display:block;filter:drop-shadow(0 .3cqw .8cqw rgba(0,0,0,.5))}
  .rl-pill{flex:none;width:100%;display:flex;border:solid #fff;border-radius:999px;overflow:hidden;font-weight:800;line-height:1}
  .rl-pill span{flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;padding:0 .7em;white-space:nowrap;overflow:hidden}
  .rl-pill .a{background:#fff;color:#0B1120;text-transform:uppercase;border-radius:999px}
  .rl-pill .b{color:#fff}
  .rl-pill--one{width:auto;min-width:46%;max-width:100%;align-self:center}.rl-pill--one span{flex:0 1 auto;padding:0 1.2em}
  .rl-value{position:absolute;display:flex;align-items:center;justify-content:flex-end;font:${VALUE_FONTS[style.valueFont]};letter-spacing:.02em;white-space:nowrap;overflow:hidden;${valueFill}}
  .rl-value span{display:block;padding:0 .04em}.rl-pre{font-size:.62em;margin-right:.04em;vertical-align:.12em}.rl-suf{font-size:.34em;margin-left:.06em}
  .rl-credit{position:absolute;display:flex;align-items:center;justify-content:flex-end;gap:.4em;max-width:${cq(380)};font-weight:600;line-height:1;color:rgba(255,255,255,.92);text-shadow:0 .1em .4em rgba(0,0,0,.6);white-space:nowrap;overflow:hidden}
  .rl-credit svg{flex:none}${layout.footer && footerInner ? `
  .rl-footer{position:absolute;left:${cq(layout.side + 6)};right:${cq(layout.side + 6)};display:flex;align-items:center;color:#fff}
  .rl-footer--light img{filter:brightness(0) invert(1)}` : ""}
  </style>${imageSlotHead(slots)}</head><body><main data-design="ranking-list" data-format="${style.format}" data-adaptive-frame>${header}${rowHtml}${layout.footer && footerInner ? `<div class="rl-footer${invertFooter ? " rl-footer--light" : ""}" style="top:${cq(layout.footer.top)};height:${cq(layout.footer.height)}">${footerInner}</div>` : ""}</main>${fitScript()}</body></html>`;
}
