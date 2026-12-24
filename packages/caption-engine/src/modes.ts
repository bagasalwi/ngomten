/**
 * Mode caption (12 Nov 2026): the three kinds of caption the desk writes (berita, informatif,
 * "ikuti referensi"), each a preset of Gaya (nada, panjang, catatan) and "utamakan referensi".
 * The caption panel shows them as three buttons in place of a dozen settings; a content's first
 * caption starts from one too (it used to be written with no direction, and 29 of 41 were made
 * again). Pure: the editor imports it (`@ngomten/caption-engine/src/modes`).
 */
import { isEmptyCaptionStyle, normalizeCaptionStyle, sameCaptionStyle, type CaptionStyle } from "./style";
import type { ContentTypeId } from "./content-types";

export type CaptionModeId = "berita" | "informatif" | "referensi";
export const CAPTION_MODE_IDS: readonly CaptionModeId[] = ["berita", "informatif", "referensi"];

export interface CaptionMode {
  id: CaptionModeId;
  label: string;
  /** One line under the buttons. */
  hint: string;
  style: CaptionStyle;
  /** "Utamakan referensi sebagai arah caption". */
  editorialPrimary: boolean;
}

export const CAPTION_MODES: Record<CaptionModeId, CaptionMode> = {
  berita: {
    id: "berita", label: "Berita",
    hint: "Kabar singkat: poin beritanya dulu, ringkasan yang penting, lalu ajakan beropini.",
    style: { tones: ["informatif"], length: "singkat", notes: "Fokus pada poin berita terbaru, berikan ringkasan penting, dan ajak audiens memberikan opini." },
    editorialPrimary: false,
  },
  informatif: {
    id: "informatif", label: "Informatif",
    hint: "Menjelaskan apa yang terjadi dan konteksnya, santai dan padat.",
    style: { tones: ["santai", "informatif"], length: "singkat", notes: "Jelaskan apa yang terjadi dan konteks yang perlu diketahui pembaca. Padat, tanpa melebih-lebihkan." },
    editorialPrimary: false,
  },
  referensi: {
    id: "referensi", label: "Ikuti referensi",
    hint: "Caption mengikuti isi, nada, dan panjang teks Referensi; AI hanya merapikannya.",
    style: { tones: [], length: "", notes: "Ikuti isi, urutan, dan nada teks referensi; pembuka caption mengikuti kalimat pembukanya. Rapikan bahasanya saja: jangan menambah sudut pandang atau fakta baru, dan jangan memanjangkannya." },
    editorialPrimary: true,
  },
};

export const isCaptionModeId = (value: unknown): value is CaptionModeId => CAPTION_MODE_IDS.includes(value as CaptionModeId);

/** What a run starts with: a mode (or none, with the person's own style). */
export interface CaptionSetup {
  mode: CaptionModeId | null;
  style: CaptionStyle;
  editorialPrimary: boolean;
}

const setupOf = (mode: CaptionModeId): CaptionSetup => ({ mode, style: normalizeCaptionStyle(CAPTION_MODES[mode].style), editorialPrimary: CAPTION_MODES[mode].editorialPrimary });

/** The mode a Tipe konten starts with: news is Berita, a scene or fan content Informatif. */
export function captionModeForType(type: ContentTypeId | null | undefined): CaptionModeId {
  return type === "news" ? "berita" : "informatif";
}

/** The mode these settings are, or null once the person changed one ("Disesuaikan"). */
export function captionModeOf(style: CaptionStyle | null | undefined, editorialPrimary: boolean): CaptionModeId | null {
  return CAPTION_MODE_IDS.find((id) => CAPTION_MODES[id].editorialPrimary === editorialPrimary && sameCaptionStyle(CAPTION_MODES[id].style, style)) ?? null;
}

/** A reference this long is a text to follow; a shorter one ("Avengers Endgame") says what the post is about. */
export const REFERENCE_TEXT_WORDS = 40;
export function isReferenceText(reference: string | null | undefined): boolean {
  return String(reference ?? "").replace(/https?:\S+/gi, " ").split(/\s+/).filter(Boolean).length >= REFERENCE_TEXT_WORDS;
}

/**
 * A content's first caption (written when the content is made): a reference text typed at Buat
 * konten is followed; else the workspace's remembered style (Profil caption → Gaya awal); else the
 * mode of its Tipe konten. A short reference stays the caption's direction without its mode:
 * "Ikuti referensi" forbids new facts, and 28 of 34 captions made that way from a line or two were
 * asked for again (24 Dec 2026).
 */
export function firstCaptionSetup(input: { reference: string | null | undefined; savedStyle: CaptionStyle | null | undefined; contentType: ContentTypeId | null | undefined }): CaptionSetup {
  if (isReferenceText(input.reference)) return setupOf("referensi");
  if (!isEmptyCaptionStyle(input.savedStyle)) return { mode: null, style: normalizeCaptionStyle(input.savedStyle), editorialPrimary: false };
  return setupOf(captionModeForType(input.contentType));
}

/**
 * What the caption panel opens with: the content's last run (its mode, or its own style), else
 * the workspace's remembered style, else the mode of its Tipe konten.
 */
export function panelCaptionSetup(input: {
  last: { mode?: CaptionModeId | null; style: CaptionStyle; editorialPrimary: boolean } | null | undefined;
  savedStyle: CaptionStyle | null | undefined;
  contentType: ContentTypeId | null | undefined;
}): CaptionSetup {
  const last = input.last;
  if (last?.mode && isCaptionModeId(last.mode)) {
    return isEmptyCaptionStyle(last.style) ? setupOf(last.mode) : { mode: captionModeOf(last.style, last.editorialPrimary), style: normalizeCaptionStyle(last.style), editorialPrimary: last.editorialPrimary };
  }
  if (last && !isEmptyCaptionStyle(last.style)) return { mode: captionModeOf(last.style, last.editorialPrimary), style: normalizeCaptionStyle(last.style), editorialPrimary: last.editorialPrimary };
  if (!isEmptyCaptionStyle(input.savedStyle)) return { mode: null, style: normalizeCaptionStyle(input.savedStyle), editorialPrimary: false };
  return setupOf(captionModeForType(input.contentType));
}

/** The request fields of a mode ("Berita" pressed). */
export const captionModeSetup = setupOf;
