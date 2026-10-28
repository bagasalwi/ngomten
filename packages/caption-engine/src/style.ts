/**
 * Caption style for one generation ("Gaya" in the caption panel): up to two tones, a length and
 * free notes. A workspace can remember one as its starting point ("Ingat gaya ini",
 * caption_style_defaults). Pure: the editor imports it (`@mokusocial/caption-engine/src/style`).
 */

export const CAPTION_TONES = [
  { id: "santai", label: "Santai", prompt: "santai dan akrab, seperti ngobrol dengan teman" },
  { id: "formal", label: "Formal", prompt: "formal dan rapi seperti media berita" },
  { id: "informatif", label: "Informatif", prompt: "informatif dan padat" },
  { id: "kritis", label: "Kritis", prompt: "kritis tapi tidak sinis" },
  { id: "hangat", label: "Hangat", prompt: "hangat dan menyentuh perasaan" },
  { id: "jenaka", label: "Jenaka", prompt: "jenaka dan ringan, boleh sedikit bercanda" },
] as const;

export const CAPTION_LENGTHS = [
  { id: "singkat", label: "Singkat", prompt: "singkat: pembuka 1 sampai 2 kalimat, isi satu paragraf pendek (paling banyak 3 kalimat)" },
  { id: "sedang", label: "Sedang", prompt: "sedang: pembuka 2 sampai 3 kalimat, isi satu sampai dua paragraf" },
  { id: "panjang", label: "Panjang", prompt: "panjang: pembuka 2 sampai 3 kalimat, isi dua sampai tiga paragraf yang lebih mendalam" },
] as const;

export type CaptionToneId = (typeof CAPTION_TONES)[number]["id"];
export type CaptionLengthId = (typeof CAPTION_LENGTHS)[number]["id"];

export const MAX_CAPTION_TONES = 2;
export const CAPTION_STYLE_NOTES_MAX = 600;

export interface CaptionStyle {
  tones: CaptionToneId[];
  /** "" = what the caption profile says. */
  length: CaptionLengthId | "";
  notes: string;
}

export const EMPTY_CAPTION_STYLE: CaptionStyle = Object.freeze({ tones: [], length: "", notes: "" }) as CaptionStyle;

const TONE_IDS = new Set<string>(CAPTION_TONES.map((tone) => tone.id));
const LENGTH_IDS = new Set<string>(CAPTION_LENGTHS.map((length) => length.id));

/** A style from anything (request body, stored JSON or its string): unknown tones dropped, at most two, notes trimmed. */
export function normalizeCaptionStyle(raw: unknown): CaptionStyle {
  let value = raw;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { value = null; }
  }
  const input = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const tones = (Array.isArray(input.tones) ? input.tones : [])
    .map((tone) => String(tone ?? "").trim().toLowerCase())
    .filter((tone, index, all) => TONE_IDS.has(tone) && all.indexOf(tone) === index)
    .slice(0, MAX_CAPTION_TONES) as CaptionToneId[];
  const length = typeof input.length === "string" && LENGTH_IDS.has(input.length) ? (input.length as CaptionLengthId) : "";
  const notes = typeof input.notes === "string" ? input.notes.replace(/\r\n?/g, "\n").trim().slice(0, CAPTION_STYLE_NOTES_MAX) : "";
  return { tones, length, notes };
}

export function isEmptyCaptionStyle(style: CaptionStyle | null | undefined): boolean {
  return !style || (!style.tones.length && !style.length && !style.notes.trim());
}

export function sameCaptionStyle(a: CaptionStyle | null | undefined, b: CaptionStyle | null | undefined): boolean {
  const left = normalizeCaptionStyle(a), right = normalizeCaptionStyle(b);
  return left.length === right.length && left.notes === right.notes
    && left.tones.length === right.tones.length && left.tones.every((tone) => right.tones.includes(tone));
}

/** One line for people: "Santai, Kritis · Singkat · dengan catatan". */
export function describeCaptionStyle(style: CaptionStyle | null | undefined): string {
  const value = normalizeCaptionStyle(style);
  return [
    value.tones.map((tone) => CAPTION_TONES.find((item) => item.id === tone)?.label ?? tone).join(", "),
    value.length ? CAPTION_LENGTHS.find((item) => item.id === value.length)?.label ?? "" : "",
    value.notes ? "dengan catatan" : "",
  ].filter(Boolean).join(" · ") || "Gaya profil caption";
}

/**
 * The prompt line for tones and length ("" when neither is set). Notes travel separately as the
 * generation's custom notes, so a style without tones keeps the old prompt byte for byte.
 */
export function formatStyleForPrompt(style: CaptionStyle | null | undefined): string {
  const value = normalizeCaptionStyle(style);
  const tones = value.tones.map((tone) => CAPTION_TONES.find((item) => item.id === tone)?.prompt).filter(Boolean);
  const length = value.length ? CAPTION_LENGTHS.find((item) => item.id === value.length)?.prompt : "";
  if (!tones.length && !length) return "";
  return [
    "Gaya untuk caption ini (mengalahkan gaya bawaan bila berbeda, tetapi susunan output tetap sama):",
    tones.length ? `- Nada: ${tones.join("; ")}.` : "",
    length ? `- Panjang: ${length}.` : "",
  ].filter(Boolean).join("\n");
}
