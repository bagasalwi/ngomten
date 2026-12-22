/**
 * The groups of the editors' Template panel (TemplateGallery): the workspace's most used templates
 * first ("Sering dipakai"), then the rest by family, each family in the order it was given.
 */
export interface TemplateGroup<T> { label: string; items: T[] }

/** Families in the order the panel shows them. */
export const TEMPLATE_FAMILIES = ["Template buatan", "Berita & cerita", "Video & kartu", "Musik", "Kutipan, fakta & daftar", "Stiker", "Bincang", "Cahaya", "Arcade", "Lainnya"] as const;
export type TemplateFamily = (typeof TEMPLATE_FAMILIES)[number];

const FAMILY_BY_ID: Record<string, TemplateFamily> = {
  // Reels
  tmpl_reels_card: "Video & kartu", tmpl_classic_white_reels: "Video & kartu", tmpl_highlight_reels: "Video & kartu",
  tmpl_news_headline_atas: "Berita & cerita", tmpl_news_breaking_bar: "Berita & cerita", tmpl_news_split_card: "Berita & cerita", tmpl_news_cinematic: "Berita & cerita",
  tmpl_pop_culture_spotlight_reels: "Berita & cerita", tmpl_culture_collage_reels: "Berita & cerita",
  tmpl_song_lyrics: "Musik",
  tmpl_reels_quote: "Kutipan, fakta & daftar", tmpl_reels_compare: "Kutipan, fakta & daftar", tmpl_reels_facts: "Kutipan, fakta & daftar", tmpl_kutipan_reels: "Kutipan, fakta & daftar",
  // Images
  tmpl_classic_white_images: "Berita & cerita", tmpl_single_image: "Berita & cerita", tmpl_spotlight_images: "Berita & cerita", tmpl_cinema_images: "Berita & cerita", tmpl_notes_images: "Berita & cerita",
  tmpl_quote_card: "Kutipan, fakta & daftar", tmpl_tweet_card: "Kutipan, fakta & daftar", tmpl_fact_card_images: "Kutipan, fakta & daftar",
  tmpl_ranking_list_images: "Kutipan, fakta & daftar", tmpl_kutipan_gambar: "Kutipan, fakta & daftar", tmpl_judul_foto: "Kutipan, fakta & daftar",
};

/** The family of a template id ("layer:<id>" for builder designs). Unknown ids of a known brand prefix follow the prefix. */
export function templateFamily(id: string): TemplateFamily {
  if (id.startsWith("layer:")) return "Template buatan";
  if (FAMILY_BY_ID[id]) return FAMILY_BY_ID[id];
  if (id.startsWith("tmpl_music_")) return "Musik";
  if (id.startsWith("tmpl_stiker_")) return "Stiker";
  if (id.startsWith("tmpl_bincang_")) return "Bincang";
  if (id.startsWith("tmpl_cahaya_")) return "Cahaya";
  if (id.startsWith("tmpl_arcade_")) return "Arcade";
  if (id.startsWith("tmpl_reels_")) return "Kutipan, fakta & daftar";
  if (id.startsWith("tmpl_news_") || id.startsWith("tmpl_carousel_") || id.startsWith("tmpl_video_")) return "Berita & cerita";
  return "Lainnya";
}

/**
 * Groups for the panel. Each template appears once: in "Sering dipakai" when it is one of
 * `frequentIds` (in that order), else in its family. Empty groups are left out.
 */
export function groupTemplates<T extends { id: string }>(items: readonly T[], frequentIds: readonly string[] = []): TemplateGroup<T>[] {
  const frequent = frequentIds.map((id) => items.find((item) => item.id === id)).filter((item): item is T => Boolean(item));
  const rest = items.filter((item) => !frequent.includes(item));
  const groups: TemplateGroup<T>[] = [{ label: "Sering dipakai", items: frequent }, ...TEMPLATE_FAMILIES.map((label) => ({ label, items: rest.filter((item) => templateFamily(item.id) === label) }))];
  return groups.filter((group) => group.items.length > 0);
}
