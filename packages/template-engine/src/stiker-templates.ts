import { CLEAN_SAMPLES, CLEAN_TEMPLATES } from "./clean-templates";
import { CAHAYA_SAMPLES, cahayaLayoutFor } from "./cahaya-templates";
import { ARCADE_SAMPLES, arcadeLayoutFor } from "./arcade-templates";
/**
 * The Stiker kit's templates (stiker.ts draws them). Imports only the other families' import-free lists: editorial-designs.ts and
 * bincang-templates.ts list them.
 *
 * The look (from the brand kit of the newsroom Ngomten was first built for, 24 Oct 2026):
 * neo-brutalist and friendly — kuning neon #EEFF33, tinta #141414, thick lines, hard shadows
 * without blur, stickers a little tilted; Archivo only. Feed posts are 3:4 (1080 × 1440) with the
 * logo slot at x 80, y 80, 96 high and one rubrik tag top right; the Reels cover is 9:16 with the
 * logo centred (170 wide at y 232) and every text between y 230 and y 1550.
 */
export type StikerLayout = "berita" | "kyc" | "ulasan" | "hottake" | "reels";
export const STIKER_LAYOUTS: readonly StikerLayout[] = ["berita", "kyc", "ulasan", "hottake", "reels"];

export const STIKER_DIMENSIONS = { width: 1080, height: 1440 } as const;
export const STIKER_REELS_DIMENSIONS = { width: 1080, height: 1920 } as const;

type KitTemplate = { id: string; slug: string; name: string; layout: StikerLayout; modes: readonly ("single" | "carousel")[]; dimensions: { width: number; height: number }; rubrik: StikerRubrik };

/** One template per rubrik format of the kit (Konten.md); the KYC carousel takes isi pages and the CTA page. */
export const STIKER_TEMPLATES: ReadonlyArray<KitTemplate> = [
  { id: "tmpl_stiker_berita", slug: "stiker-berita", name: "Stiker · Berita", layout: "berita", modes: ["single"], dimensions: STIKER_DIMENSIONS, rubrik: "berita" },
  { id: "tmpl_stiker_kyc", slug: "stiker-kyc", name: "Stiker · Tahukah Kamu", layout: "kyc", modes: ["carousel"], dimensions: STIKER_DIMENSIONS, rubrik: "kyc" },
  { id: "tmpl_stiker_ulasan", slug: "stiker-ulasan", name: "Stiker · Ulasan", layout: "ulasan", modes: ["single"], dimensions: STIKER_DIMENSIONS, rubrik: "ulasan" },
  { id: "tmpl_stiker_hottake", slug: "stiker-hottake", name: "Stiker · Hot Take", layout: "hottake", modes: ["single"], dimensions: STIKER_DIMENSIONS, rubrik: "hottake" },
  { id: "tmpl_stiker_reels_cover", slug: "stiker-reels-cover", name: "Stiker · Cover Reels", layout: "reels", modes: ["single"], dimensions: STIKER_REELS_DIMENSIONS, rubrik: "berita" },
];

/** The kit's Reels cover: a design for a video's cover (CoverPicker "Desain"), never an image post. */
export const STIKER_REELS_COVER_IDS: readonly string[] = ["tmpl_stiker_reels_cover"];

export const stikerLayoutFor = (templateId?: string | null): StikerLayout | undefined =>
  STIKER_TEMPLATES.find((template) => template.id === templateId)?.layout;

/** A new KYC carousel: the cover, four isi pages and the CTA page (Konten.md: carousel of six). */
export function stikerCarouselSlides(layout: StikerLayout | undefined): ("cover" | "textImage" | "closing")[] {
  return layout === "kyc" ? ["cover", "textImage", "textImage", "textImage", "textImage", "closing"] : ["cover"];
}

// --- Rubrik (tag), theme, logo, emphasis --------------------------------------------------------
export type StikerRubrik = "berita" | "kyc" | "ulasan" | "hottake" | "mokuzine" | "kolab";
export const STIKER_RUBRIKS: Record<StikerRubrik, { name: string; tag: string; color: string }> = {
  berita: { name: "Berita", tag: "Berita", color: "#EEFF33" },
  kyc: { name: "Tahukah Kamu", tag: "Tahukah Kamu", color: "#9EC5FF" },
  ulasan: { name: "Ulasan", tag: "Ulasan", color: "#FF9ECF" },
  hottake: { name: "Hot Take", tag: "Hot Take", color: "#FF8A3D" },
  mokuzine: { name: "Zine", tag: "Zine", color: "#C9B6FF" },
  kolab: { name: "Kolab", tag: "Kolab", color: "#141414" },
};

/** Kertas: krem pages, tinta lines and shadows. Tinta: dark pages, krem lines, kuning shadows. */
export type StikerTheme = "kertas" | "tinta";
/** Utama: the default wordmark; Putih: kertas wordmark for busy photos; brand: the workspace's own logo. */
export type StikerLogo = "auto" | "utama" | "putih" | "brand";
/** The headline's one key word: a kuning block (sorot) or Archivo Black Italic, never both. */
export type StikerEmphasis = "auto" | "sorot" | "italic";

export interface StikerStyle { layout: StikerLayout; rubrik: StikerRubrik; theme: StikerTheme; logo: Exclude<StikerLogo, "auto">; emphasis: Exclude<StikerEmphasis, "auto">; autoFit: boolean }

export function resolveStikerStyle(style: Record<string, any> | undefined, layoutFallback: StikerLayout = "berita"): StikerStyle {
  const s = style || {};
  const layout = (STIKER_LAYOUTS as readonly string[]).includes(s.mkLayout) ? s.mkLayout as StikerLayout : layoutFallback;
  const rubrik = s.mkRubrik in STIKER_RUBRIKS ? s.mkRubrik as StikerRubrik : STIKER_TEMPLATES.find((template) => template.layout === layout)?.rubrik || "berita";
  const theme: StikerTheme = layout === "hottake" ? "tinta" : s.mkTheme === "tinta" ? "tinta" : "kertas";
  const logo = ["utama", "putih", "brand"].includes(s.mkLogo) ? s.mkLogo : "brand";
  const emphasis = s.mkEmphasis === "sorot" || s.mkEmphasis === "italic" ? s.mkEmphasis : layout === "kyc" ? "italic" : "sorot";
  return { layout, rubrik, theme, logo, emphasis, autoFit: s.headline?.autoFit !== false };
}

/** An Indonesian message for a page style the kit cannot draw, else null. */
export function validateStikerStyle(value: Record<string, any>): string | null {
  if (value.mkLayout !== undefined && !(STIKER_LAYOUTS as readonly string[]).includes(value.mkLayout)) return "Tata letak Stiker tidak dikenal.";
  if (value.mkRubrik !== undefined && !(value.mkRubrik in STIKER_RUBRIKS)) return "Rubrik Stiker tidak dikenal.";
  if (value.mkTheme !== undefined && !["kertas", "tinta"].includes(value.mkTheme)) return "Tema Stiker tidak dikenal.";
  if (value.mkLogo !== undefined && !["auto", "utama", "putih", "brand"].includes(value.mkLogo)) return "Logo Stiker tidak dikenal.";
  if (value.mkEmphasis !== undefined && !["auto", "sorot", "italic"].includes(value.mkEmphasis)) return "Penekanan judul Stiker tidak dikenal.";
  return null;
}

/** Editor labels per layout (cover fields); "" hides a field. Source = the line at the bottom. */
export const STIKER_FIELD_LABELS: Record<StikerLayout, { badge: string; title: string; subtitle: string; source: string; badgePlaceholder?: string; subtitlePlaceholder?: string; sourcePlaceholder?: string }> = {
  berita: { badge: "Label di tag (opsional)", title: "Judul (maks. 10 kata)", subtitle: "Konteks, satu kalimat", source: "Sumber · tanggal", badgePlaceholder: "Contoh: Rumor", sourcePlaceholder: "Contoh: Crunchyroll · 24 Okt 2026" },
  kyc: { badge: "Nomor episode", title: "Judul pertanyaan", subtitle: "Catatan bawah", source: "", badgePlaceholder: "Contoh: 12", subtitlePlaceholder: "Seri edukasi kultur pop" },
  ulasan: { badge: "Skor", title: "Judul karya", subtitle: "Vonis, lalu kelebihan (+) dan kekurangan (–)", source: "Tempat nonton · durasi", badgePlaceholder: "Contoh: 8,5/10", subtitlePlaceholder: "Wajib tonton kalau kamu suka Frieren.\n+ Animasi\n+ Musik\n– Tempo lambat", sourcePlaceholder: "Contoh: Netflix · 12 episode" },
  hottake: { badge: "Label di tag (opsional)", title: "Opini (maks. 12 kata)", subtitle: "Alasan singkat", source: "Ajakan", sourcePlaceholder: "Setuju? Tulis di komentar" },
  reels: { badge: "Info (diskon atau tanggal)", title: "Nama event atau topik", subtitle: "Hook", source: "", badgePlaceholder: "Contoh: 25–26 Okt", subtitlePlaceholder: "side quest hari ini" },
};

/**
 * Sample words for template pictures (bank, pickers): the badge means a tag label, an episode
 * number, a score or the Reels info here, so the generic sample category ("KULTUR") would read wrong.
 */
export const STIKER_SAMPLES: Record<StikerLayout, { headline: string; badge: string; summary: string; source: string }> = {
  berita: { headline: "Cerita di **balik** layar", badge: "", summary: "Satu kalimat konteks: kapan, di mana, kenapa penting.", source: "Rilis resmi · 24 Okt" },
  kyc: { headline: "Kenapa cosplay bisa **sepopuler ini**?", badge: "12", summary: "Seri edukasi kultur pop", source: "" },
  ulasan: { headline: "Judul karya", badge: "8,5/10", summary: "Wajib tonton kalau kamu suka cerita yang pelan.\n+ Animasi\n+ Musik\n– Tempo lambat", source: "Netflix · 12 episode" },
  hottake: { headline: "Opini panas dalam **satu** kalimat", badge: "", summary: "Satu alasan singkat. Tantang idenya, bukan orangnya.", source: "" },
  reels: { headline: "NAMA EVENT", badge: "25–26 Okt", summary: "side quest hari ini", source: "" },
};

/** A template picture's words: the kit's own samples for its templates, else the given ones. */
export function templatePreviewSample<T extends { headline?: string; category?: string; summary?: string; source?: string; content?: Record<string, any> }>(templateId: string, sample: T): T {
  const clean = CLEAN_TEMPLATES.find((template) => template.id === templateId)?.layout;
  if (clean) return { ...sample, ...CLEAN_SAMPLES[clean], category: "" };
  const layout = stikerLayoutFor(templateId);
  const cahaya = cahayaLayoutFor(templateId);
  const arcade = arcadeLayoutFor(templateId);
  const kit = layout ? STIKER_SAMPLES[layout] : cahaya ? CAHAYA_SAMPLES[cahaya] : arcade ? ARCADE_SAMPLES[arcade] : undefined;
  if (!kit) return sample;
  return { ...sample, headline: kit.headline, category: kit.badge, summary: kit.summary, source: kit.source, ...("content" in kit && kit.content ? { content: kit.content } : {}) };
}
