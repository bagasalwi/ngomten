/**
 * The designs Siapkan workspace offers in its Desain step: the well-known ones of each format,
 * with a line on what each is for. The rest of the bank (Bincang, Stiker, Music, the news reels…)
 * stays on the Template page. Classic White (reel and image) is always on: uploads, "Buat juga"
 * and the automatic drafts start from it (DEFAULT_OUTPUT_TEMPLATE).
 */
export const SETUP_TEMPLATE_GROUPS = [
  {
    id: "video", label: "Video", templates: [
      { id: "tmpl_classic_white_reels", hint: "Video di tengah, judul dan sumber di kartu putih." },
      { id: "tmpl_reels_card", hint: "Kartu judul melayang di atas video penuh." },
      { id: "tmpl_highlight_reels", hint: "Judul bersorot per baris, untuk klip pendek." },
      { id: "tmpl_kutipan_reels", hint: "Satu kutipan dengan foto atau video." },
      { id: "tmpl_reels_quote", hint: "Kutipan tokoh dengan teks asli dan terjemahan." },
      { id: "tmpl_reels_facts", hint: "Beberapa fakta bergantian di atas video." },
    ],
  },
  {
    id: "gambar", label: "Gambar dan carousel", templates: [
      { id: "tmpl_classic_white_images", hint: "Judul di atas foto, latar putih. Bisa carousel." },
      { id: "tmpl_single_image", hint: "Foto besar dengan panel judul gelap." },
      { id: "tmpl_news_poster_images", hint: "Poster berita dengan judul tebal di tengah." },
      { id: "tmpl_news_new_images", hint: "Satu sampai tiga foto dengan panel judul." },
      { id: "tmpl_fact_card_images", hint: "Kartu fakta singkat dengan foto." },
      { id: "tmpl_quote_card", hint: "Kutipan dalam kotak terang di atas foto." },
      { id: "tmpl_tweet_card", hint: "Postingan X sebagai kartu, dari link." },
      { id: "tmpl_cinema_images", hint: "Gelap dan sinematik, untuk film dan serial." },
      { id: "tmpl_notes_images", hint: "Catatan redaksi dengan serif di latar krem." },
      { id: "tmpl_spotlight_images", hint: "Foto penuh dengan panel judul di bawah." },
      { id: "tmpl_ranking_list_images", hint: "Daftar peringkat sampai delapan baris." },
      { id: "tmpl_judul_foto", hint: "Judul besar di atas foto, tanpa panel." },
    ],
  },
] as const;

export const REQUIRED_SETUP_TEMPLATES: readonly string[] = ["tmpl_classic_white_reels", "tmpl_classic_white_images"];
export const SETUP_TEMPLATE_IDS: readonly string[] = SETUP_TEMPLATE_GROUPS.flatMap((group) => group.templates.map((template) => template.id));
