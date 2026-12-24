/**
 * Tipe konten (Bagas's spec of 2 Nov 2026, P1-1): what kind of post a content is, chosen at Buat
 * konten and changeable in the caption panel's Identitas. Each type sets the headline pattern and
 * caption rules the AI follows, the design's tagline and its default category, and whether the
 * content's origin (fan made, AI) must be named. Workspaces edit the presets on Profil caption;
 * the defaults below are the practice of the newsroom Ngomten was built for. Stored on the content as metadata `content_type`.
 */

export type ContentTypeId = "news" | "reupload" | "fan";
export const CONTENT_TYPE_IDS: readonly ContentTypeId[] = ["news", "reupload", "fan"];
export const CONTENT_TYPE_KEY = "content_type";

export interface ContentTypePreset {
  id: ContentTypeId;
  label: string;
  /** One line under the choice. */
  hint: string;
  /** How the headline is written (prompt text). */
  headline: string;
  /** Rules for the caption body (prompt text). */
  caption: string;
  /** The design's tagline: `null` = the brand's own (e.g. "KABAR NEWS"), "" = none. */
  tagline: string | null;
  /** The design's first badge; the second (Anime / Film / Series) comes from Identitas. */
  category: string | null;
  /** The headline and caption must say the content is fan made / AI (Asal konten). */
  requiresOrigin: boolean;
}

export const DEFAULT_CONTENT_TYPES: Record<ContentTypeId, ContentTypePreset> = {
  news: {
    id: "news", label: "Berita", hint: "Kabar baru: rilis, trailer, pengumuman, tanggal tayang.",
    headline: "Judul berita yang konkret dan faktual: karya, apa yang terjadi, kapan/di mana. Contoh: \"Your Name Kembali ke Layar Lebar dalam Versi 4K, Tayang di CGV 2 Desember 2026\". Tebalkan bagian intinya dengan **…**.",
    caption: "Tulis sebagai berita: fakta dulu (apa, kapan, siapa), lalu konteksnya untuk penonton Indonesia. Tanpa opini yang tidak didukung sumber.",
    tagline: null, category: null, requiresOrigin: false,
  },
  reupload: {
    id: "reupload", label: "Reupload adegan", hint: "Momen dari karya yang sudah tayang atau tamat; bukan kabar baru.",
    // Until 24 Dec 2026 the pattern was "Momen X Bikin …"; the desk wrote nearly every one of them again.
    headline: "Judul tentang isi adegannya, sekonkret mungkin: siapa atau karya apa, apa yang terjadi, dan apa yang menarik darinya. Boleh dibuka dengan pertanyaan atau \"Masih Ingat …?\" bila memang nostalgia; jangan memakai pola \"Momen X Bikin …\". Bila isinya trailer, teaser, atau pengumuman yang baru, tulis sebagai berita: karyanya, apa yang baru, dan tanggalnya. Selain itu JANGAN memakai kata \"kembali\", \"resmi\", atau apa pun yang menyiratkan ada rilis atau kabar baru. Tebalkan bagian intinya dengan **…**.",
    caption: "Ceritakan adegannya dan kenapa membekas, dari sudut penonton. Jangan mengarang kabar baru, tanggal, atau reaksi komunitas yang tidak ada di sumber.",
    tagline: "", category: null, requiresOrigin: false,
  },
  fan: {
    id: "fan", label: "Fan / AI", hint: "Buatan fans atau AI: edit, animasi fan, cover, video AI.",
    headline: "Judul menyebut pembuatnya di depan: \"Seorang fan membuat …\" atau \"Fans membuat …\"; bila dibuat dengan AI, sebut \"video AI\". Jangan menyiratkan ini resmi, canon, atau dianimasikan studio.",
    // No "@akun" by default (Aturan redaksi): the account's credit is the design's Sumber line.
    caption: "Sebutkan di pembuka bahwa ini buatan fan atau AI (sesuai Asal konten); sebut pembuatnya dengan nama bila diketahui, tanpa @akun (kredit akun ada di Sumber desain). Jangan menyebut studio, staf, atau rilis seolah resmi.",
    tagline: "", category: null, requiresOrigin: true,
  },
};

export const isContentTypeId = (value: unknown): value is ContentTypeId => CONTENT_TYPE_IDS.includes(value as ContentTypeId);

/** The workspace's presets: the defaults with the stored edits (texts, tagline, category) on top. */
export function mergeContentTypePresets(stored: unknown): Record<ContentTypeId, ContentTypePreset> {
  const out = { ...DEFAULT_CONTENT_TYPES };
  const value = stored && typeof stored === "object" ? stored as Record<string, any> : {};
  for (const id of CONTENT_TYPE_IDS) {
    const edit = value[id];
    if (!edit || typeof edit !== "object") continue;
    const text = (key: keyof ContentTypePreset, max: number) => (typeof edit[key] === "string" ? String(edit[key]).trim().slice(0, max) : undefined);
    out[id] = {
      ...DEFAULT_CONTENT_TYPES[id],
      ...(text("headline", 1200) !== undefined ? { headline: text("headline", 1200)! || DEFAULT_CONTENT_TYPES[id].headline } : {}),
      ...(text("caption", 1200) !== undefined ? { caption: text("caption", 1200)! || DEFAULT_CONTENT_TYPES[id].caption } : {}),
      // tagline: null means "the brand's"; a string (even empty) is the exact text.
      ...(edit.tagline === null || typeof edit.tagline === "string" ? { tagline: edit.tagline === null ? null : String(edit.tagline).trim().slice(0, 40) } : {}),
      ...(edit.category === null || typeof edit.category === "string" ? { category: edit.category === null ? null : String(edit.category).trim().slice(0, 80) } : {}),
    };
  }
  return out;
}

/** The content's type from its metadata rows (newest manual row), or null when never chosen. */
export function contentTypeFromMetadata(rows: Array<{ key: string; value: string; createdAt?: unknown }>): ContentTypeId | null {
  const row = [...rows].filter((r) => r.key === CONTENT_TYPE_KEY && isContentTypeId(r.value))
    .sort((a, b) => +new Date(String(b.createdAt ?? 0)) - +new Date(String(a.createdAt ?? 0)))[0];
  return row ? (row.value as ContentTypeId) : null;
}

/** The prompt block for a type: its headline pattern and caption rules. */
export function contentTypeInstruction(preset: ContentTypePreset | null | undefined): string {
  if (!preset) return "";
  return [`Tipe konten: ${preset.label}.`, `Judul: ${preset.headline}`, `Caption: ${preset.caption}`].join("\n");
}

/** The design's tagline for a type: the brand's when the preset leaves it, else the preset's text. */
export function taglineForContentType(preset: ContentTypePreset | null | undefined, brandTagline: string): string {
  if (!preset || preset.tagline === null) return brandTagline;
  return preset.tagline;
}
