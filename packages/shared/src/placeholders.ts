/**
 * Text that only stands in for real content: the template caption the engine wrote when the AI
 * gave no answer ("karya ini: Ketika Batas…", "Catatan kurasi: …"), the old default credit and
 * headline. Never saved since 2 Nov 2026; still found on older contents, so Render and
 * Publikasikan refuse it and the content list offers "Perlu dilengkapi".
 */

/** The sample headlines (and the template caption's) a design may still show. */
// The last two are the seeds of earlier versions, still in older contents.
const PLACEHOLDER_HEADLINES = ["JUDUL BERITA UTAMA", "KABAR TERKINI", "BERITA KULTUR TERBARU", "KABAR KULTUR TERKINI"];
const PLACEHOLDER_HEADLINE_PATTERNS: RegExp[] = [
  /^\s*karya ini\s*:/i,
  /Ketika Batas Antara Realitas dan Ekspektasi Perlahan Memudar/i,
  /Perkembangan Terbaru dan Sorotan Penting\s*$/i,
];

/** The credit the worker used to write when it knew none. */
export const PLACEHOLDER_SOURCES = ["© SOURCE / OFFICIAL PRODUCTION COMMITTEE"];

/** Phrases only the template caption has (its hook and body), and the notes it pasted in. */
const PLACEHOLDER_CAPTION_PATTERNS: RegExp[] = [
  /^\s*Catatan kurasi\s*:/im,
  /Ada rasa dingin yang aneh setiap kali kita mengingat kembali/i,
  /Narasi yang dibangun membawa kita menyelami kerapuhan identitas/i,
  /#karyaini\b/i,
];

const text = (value: unknown) => (typeof value === "string" ? value : "");

export function isPlaceholderHeadline(value: unknown): boolean {
  const headline = text(value).replace(/\*\*/g, "").trim();
  if (!headline) return false;
  return PLACEHOLDER_HEADLINES.includes(headline.toUpperCase()) || PLACEHOLDER_HEADLINE_PATTERNS.some((pattern) => pattern.test(headline));
}

export function isPlaceholderSource(value: unknown): boolean {
  const source = text(value).trim().toUpperCase();
  return Boolean(source) && PLACEHOLDER_SOURCES.some((placeholder) => source === placeholder.toUpperCase());
}

export function isPlaceholderCaption(value: unknown): boolean {
  const caption = text(value);
  return Boolean(caption.trim()) && PLACEHOLDER_CAPTION_PATTERNS.some((pattern) => pattern.test(caption));
}

/** Where a person fixes an issue: the editor task (rail) that holds the field (the origin is in the Caption panel's Identitas). */
export type ReadinessTask = "judul" | "sumber" | "caption";

export interface ReadinessIssue {
  field: "headline" | "source" | "caption" | "origin";
  task: ReadinessTask;
  message: string;
  /** False: a warning shown before posting that does not stop it ("Asal konten" not settled). */
  blocking?: boolean;
}

/** The issues that stop Render / Publikasikan (warnings are shown but do not). */
export const blockingIssues = (issues: ReadinessIssue[]): ReadinessIssue[] => issues.filter((issue) => issue.blocking !== false);

/**
 * Why an output is not ready to render or post. `needsHeadline`: the design shows the headline
 * (the editorial reels and image designs; not music or layer designs without a title). The caption
 * is checked for posting only (`caption` given): missing, or the template caption.
 */
export function readinessIssues(input: {
  headline?: unknown;
  source?: unknown;
  needsHeadline?: boolean;
  caption?: { text: unknown } | null;
  checkCaption?: boolean;
}): ReadinessIssue[] {
  const issues: ReadinessIssue[] = [];
  const headline = text(input.headline).replace(/\*\*/g, "").trim();
  if (isPlaceholderHeadline(headline)) issues.push({ field: "headline", task: "judul", message: "Judul masih teks contoh. Tulis judul untuk konten ini." });
  else if (input.needsHeadline && !headline) issues.push({ field: "headline", task: "judul", message: "Judul belum diisi." });
  if (isPlaceholderSource(input.source)) issues.push({ field: "source", task: "sumber", message: "Sumber masih teks contoh. Isi kredit hak cipta yang benar, atau kosongkan." });
  if (input.checkCaption) {
    const caption = text(input.caption?.text);
    if (!caption.trim()) issues.push({ field: "caption", task: "caption", message: "Caption belum ada. Buat caption dulu di panel Caption." });
    else if (isPlaceholderCaption(caption)) issues.push({ field: "caption", task: "caption", message: "Caption masih teks templat, bukan tulisan AI. Buat caption baru di panel Caption." });
  }
  return issues;
}
