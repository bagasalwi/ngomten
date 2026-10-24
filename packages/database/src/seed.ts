import { db, schema, poolConnection } from "./index";

/**
 * Development seed: the Mokultur workspace as production has it after migrations 0016 and 0017
 * (brand, caption profile, templates). Mokultur-specific data lives here and in the migrations,
 * never in the application code.
 */
const MOKULTUR_BRAND = {
  primaryLogoUrl: "/logos/logo-mokultur.png", primaryLogoName: "Mokultur", secondaryLogoUrl: "/logos/logo-ngobrolin.png", secondaryLogoName: "Ngobrolin Kultur",
  socialFooterUrl: "/logos/footer-mokultur.png", instagram: "@mokultur", website: "mokultur.com", tiktok: "@mokultur", youtube: "", x: "",
  watermark: "MOKULTUR", byline: "Mokultur", tagline: "MOKULTUR NEWS", category: "Know Your Culture", accent: "#AD171C", ink: "#000000", highlight: "#F1FF32",
};
const DEFAULT_WORKSPACE = { id: "ws_mokultur", name: "Mokultur", slug: "mokultur", brand: MOKULTUR_BRAND };
/** Mokultur's display names for bank templates whose bank name is neutral (0017). */
const MOKULTUR_TEMPLATE_NAMES: Record<string, string> = {
  tmpl_carousel_mokultur_v1: "Mokultur Editorial V1", tmpl_video_mokultur_v1: "Mokultur Reel V1",
  tmpl_mokultur_single_image: "Mokultur Single Image", tmpl_mokultur_quote_card: "Mokultur Kutipan", tmpl_mokultur_tweet_card: "Mokultur Tweet", tmpl_mokultur_news_poster_images: "Mokultur News Poster",
  tmpl_mokultur_cinema_images: "Mokultur Cinema", tmpl_mokultur_notes_images: "Mokultur Editorial Notes",
  tmpl_mokultur_reels_card: "Mokultur Reels Card", tmpl_mokultur_white_reels: "Mokultur Classic White Reels (1080x1920)",
  tmpl_mokultur_white_images: "Mokultur Classic White Images (1080x1350)", tmpl_mokultur_news_new_images: "Mokultur News New",
  tmpl_mokultur_fact_card_images: "Mokultur Kartu Fakta", tmpl_mokultur_music_lyrics: "Mokultur Music", tmpl_mokultur_highlight: "Mokultur Highlight",
  // 0018: the music layouts.
  tmpl_music_now_playing: "Mokultur Music · Now Playing", tmpl_music_big_lyrics: "Mokultur Music · Lirik Besar", tmpl_music_vinyl: "Mokultur Music · Vinyl",
  tmpl_music_anime_credit: "Mokultur Music · Anime OP", tmpl_music_lyric_meaning: "Mokultur Music · Arti Lirik",
  // 0019: Reels Quote, Compare and Facts.
  tmpl_reels_quote: "Mokultur Reels · Kutipan Karakter", tmpl_reels_compare: "Mokultur Reels · Perbandingan", tmpl_reels_facts: "Mokultur Reels · Fakta Menarik",
  // 0020: Ranking List.
  tmpl_ranking_list_images: "Mokultur Ranking",
};
import { eq } from "drizzle-orm";

async function seed() {
  console.log("Seeding Mokusocial database...");

  const initialAdminPassword = process.env.INITIAL_ADMIN_PASSWORD;
  if (!initialAdminPassword || initialAdminPassword.length < 16) {
    throw new Error("INITIAL_ADMIN_PASSWORD must contain at least 16 characters");
  }

  // 1. Seed default user
  const existingUser = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, "admin@mokultur.com"))
    .limit(1);

  if (existingUser.length === 0) {
    await db.insert(schema.users).values({
      id: "usr_admin",
      email: "admin@mokultur.com",
      username: "admin",
      name: "Mokultur Admin",
      role: "admin",
    });
    console.log("Seeded admin user.");
  }

  // 1b. Seed user bagasalwi
  const existingBagas = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.username, "bagasalwi"))
    .limit(1);

  if (existingBagas.length === 0) {
    const passwordHash = await Bun.password.hash(initialAdminPassword, { algorithm: "argon2id" });
    await db.insert(schema.users).values({
      id: "usr_bagasalwi",
      email: "bagasalwi@mokultur.com",
      username: "bagasalwi",
      passwordHash,
      name: "Bagas Alwi",
      role: "admin",
    });
    console.log("Seeded bagasalwi user.");
  }

  // 1c. The Mokultur workspace; both seeded admins are its admins.
  const [existingWorkspace] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, DEFAULT_WORKSPACE.id)).limit(1);
  if (!existingWorkspace) {
    await db.insert(schema.workspaces).values({ ...DEFAULT_WORKSPACE });
    console.log("Seeded Mokultur workspace.");
  }
  for (const userId of ["usr_admin", "usr_bagasalwi"]) {
    await db.insert(schema.workspaceMembers).values({ workspaceId: DEFAULT_WORKSPACE.id, userId, role: "admin" })
      .onDuplicateKeyUpdate({ set: { role: "admin" } });
  }

  // 2. Seed MOKULTUR CAPTION profile (Section 31-34)
  const existingProfile = await db
    .select()
    .from(schema.captionProfiles)
    .where(eq(schema.captionProfiles.slug, "mokultur-caption"))
    .limit(1);

  // Exactly the prompt production used before 0017 (DEFAULT_MOKULTUR_SYSTEM_PROMPT).
  const mokulturSystemPrompt = `Saya ingin format ini digunakan jika prompt mengandung trigger "MOKULTUR CAPTION". Formatnya adalah sebagai berikut:
1. Headline (##): Judul lengkap dengan format menarik & target bagi yang mengerti konteksnya.
2. Hook: Paragraf pembuka yang menarik dan relate dengan konteksnya.
3. Paragraf: Analisis & sinopsis sangat singkat dan tanpa kata-kata "Secara Analitis".
4. Data Teknis (jangan tulis label "Data Teknis:" karena caption langsung di-copy paste):
Anime/Film: [Judul]
Studio: [Cari studio di internet]
Genre/Status: [Kategori]
Release: [Tanggal]
5. Engagement: Pertanyaan interaktif singkat untuk followers (tanpa label "Engagement:"), lalu 5 hashtag relevan dengan huruf kecil.

Wording text: Santai, Nostalgik, modern, melankolis, detail, tidak terlalu formal.
Tampilkan sumbernya lengkap seperti "© Matsuki Ikka / Shogakukan / Nippon Sangoku Production Committee, © Eiichiro Oda / Shueisha © Tomorrow Studios / Netflix."
Lalu sebelum hashtag tampilkan "This content is for informational and entertainment purposes only."
Jangan gunakan "—".

Susunan output (wajib, dipisahkan satu baris kosong):
## [Headline]

[Hook]

[Paragraf analisis & sinopsis, boleh 1 sampai 2 paragraf]

Anime/Film: [Judul resmi, boleh ditambah judul Jepang dalam kurung]
Studio: [Studio]
Genre/Status: [Genre / Status]
Release: [Tanggal atau periode rilis]

[Pertanyaan interaktif]

© [Pemegang hak cipta lengkap, satu baris per pemegang]

This content is for informational and entertainment purposes only.

#hashtag1 #hashtag2 #hashtag3 #hashtag4 #hashtag5

Jangan menulis teks lain di luar susunan ini. Jangan mengarang fakta: kalau studio, rilis, atau hak cipta tidak bisa dipastikan, tulis "Belum diumumkan" dan jangan tulis baris ©.`;

  if (existingProfile.length === 0) {
    await db.insert(schema.captionProfiles).values({
      id: "cap_prof_mokultur",
      workspaceId: DEFAULT_WORKSPACE.id,
      name: "MOKULTUR CAPTION",
      slug: "mokultur-caption",
      trigger: "MOKULTUR CAPTION",
      description: "Editorial caption tone for Mokultur social media with verified metadata, disclaimer, and 5 hashtags",
      language: "id",
      systemPrompt: mokulturSystemPrompt,
      // The prompt already holds format, style and footer; extra instructions would change it.
      formatInstruction: "",
      styleInstruction: "",
      footerInstruction: "",
      disclaimer: "This content is for informational and entertainment purposes only.",
      version: 1,
      isActive: true,
    });
    console.log("Seeded MOKULTUR CAPTION profile.");
  }

  // 3. Seed Templates
  // 3a. Carousel template: mokultur-editorial-v1
  const existingCarouselTemplate = await db
    .select()
    .from(schema.templates)
    .where(eq(schema.templates.slug, "mokultur-editorial-v1"))
    .limit(1);

  if (existingCarouselTemplate.length === 0) {
    await db.insert(schema.templates).values({
      id: "tmpl_carousel_mokultur_v1",
      name: "Editorial V1",
      slug: "mokultur-editorial-v1",
      type: "carousel",
      version: 1,
      renderer: "html",
      defaultConfig: {
        format: "instagram_portrait",
        width: 1080,
        height: 1350,
        theme: "dark_editorial",
        primaryColor: "#E53E3E",
        backgroundColor: "#0F1117",
        textColor: "#F7FAFC",
      },
      schema: {
        slideTypes: ["cover", "textImage", "quote", "closing"],
        fields: {
          cover: [
            { key: "title", type: "text", label: "Title", required: true },
            { key: "subtitle", type: "text", label: "Subtitle", required: false },
            { key: "image", type: "asset", label: "Background Image", required: false },
            { key: "badge", type: "text", label: "Category / Badge", required: false },
          ],
          textImage: [
            { key: "heading", type: "text", label: "Heading", required: true },
            { key: "body", type: "textarea", label: "Body Text", required: true },
            { key: "image", type: "asset", label: "Slide Image", required: false },
            { key: "alignment", type: "select", label: "Alignment", options: ["left", "right", "center"], default: "left" },
            { key: "source", type: "text", label: "Source Note", required: false },
          ],
          quote: [
            { key: "quote", type: "textarea", label: "Quote", required: true },
            { key: "author", type: "text", label: "Author / Character", required: true },
            { key: "note", type: "text", label: "Context / Subtext", required: false },
          ],
          closing: [
            { key: "cta", type: "text", label: "Call to Action", default: "Follow @mokultur untuk kurasi kultur pop Jepang lainnya" },
            { key: "handle", type: "text", label: "Social Handle", default: "@mokultur" },
          ],
        },
      },
      isActive: true,
    });
    console.log("Seeded Mokultur Editorial V1 template.");
  }

  // 3b. Video template: mokultur-reel-v1
  const existingVideoTemplate = await db
    .select()
    .from(schema.templates)
    .where(eq(schema.templates.slug, "mokultur-reel-v1"))
    .limit(1);

  if (existingVideoTemplate.length === 0) {
    await db.insert(schema.templates).values({
      id: "tmpl_video_mokultur_v1",
      name: "Reel V1",
      slug: "mokultur-reel-v1",
      type: "video",
      version: 1,
      renderer: "remotion",
      defaultConfig: {
        width: 1080,
        height: 1920,
        fps: 30,
        durationInFrames: 300,
      },
      schema: {
        fields: [
          { key: "headline", type: "text", label: "Headline", required: true },
          { key: "category", type: "text", label: "Category", default: "Anime & Film" },
          { key: "source", type: "text", label: "Source Handle", default: "@mokultur" },
          { key: "sourceVideo", type: "asset", label: "Source Video Asset", required: false },
          { key: "layout", type: "select", label: "Layout", options: ["news-v1", "editorial-v1"], default: "news-v1" },
        ],
      },
      isActive: true,
    });
    console.log("Seeded Mokultur Reel V1 template.");
  }

  // 3c. News templates
  const newsTemplates = [
    { id: "tmpl_mokultur_single_image", name: "Single Image", slug: "mokultur-single-image", type: "carousel" as const },
    { id: "tmpl_mokultur_quote_card", name: "Kutipan", slug: "mokultur-quote-card", type: "carousel" as const },
    { id: "tmpl_mokultur_tweet_card", name: "Tweet", slug: "mokultur-tweet-card", type: "carousel" as const },
    // 0034: Kutipan + Gambar and Judul Foto (clean.ts).
    { id: "tmpl_mokultur_kutipan_gambar", name: "Kutipan + Gambar", slug: "mokultur-kutipan-gambar", type: "carousel" as const },
    { id: "tmpl_mokultur_judul_foto", name: "Judul Foto", slug: "mokultur-judul-foto", type: "carousel" as const },
    // 0033: the Mokultur brand kit (bank only).
    { id: "tmpl_mk_berita", name: "Mokultur · Berita", slug: "mokultur-kit-berita", type: "carousel" as const },
    { id: "tmpl_mk_kyc", name: "Mokultur · Know Your Culture", slug: "mokultur-kit-kyc", type: "carousel" as const },
    { id: "tmpl_mk_ulasan", name: "Mokultur · Ulasan", slug: "mokultur-kit-ulasan", type: "carousel" as const },
    { id: "tmpl_mk_hottake", name: "Mokultur · Hot Take", slug: "mokultur-kit-hottake", type: "carousel" as const },
    { id: "tmpl_mk_reels_cover", name: "Mokultur · Cover Reels", slug: "mokultur-kit-reels-cover", type: "carousel" as const },
    { id: "tmpl_nk_kabar", name: "Ngobrolin · Kabar kultur", slug: "ngobrolin-kabar", type: "carousel" as const },
    { id: "tmpl_nk_kutipan", name: "Ngobrolin · Kutipan", slug: "ngobrolin-kutipan", type: "carousel" as const },
    { id: "tmpl_nk_hottake", name: "Ngobrolin · Hot take", slug: "ngobrolin-hottake", type: "carousel" as const },
    { id: "tmpl_nk_peringkat", name: "Ngobrolin · Peringkat", slug: "ngobrolin-peringkat", type: "carousel" as const },
    { id: "tmpl_nk_versus", name: "Ngobrolin · Versus", slug: "ngobrolin-versus", type: "carousel" as const },
    { id: "tmpl_nk_carousel", name: "Ngobrolin · Carousel", slug: "ngobrolin-carousel", type: "carousel" as const },
    { id: "tmpl_nk_berita_penuh", name: "Ngobrolin · Berita foto penuh", slug: "ngobrolin-berita-penuh", type: "carousel" as const },
    { id: "tmpl_nk_berita_atas", name: "Ngobrolin · Berita foto atas", slug: "ngobrolin-berita-atas", type: "carousel" as const },
    { id: "tmpl_nk_fakta_angka", name: "Ngobrolin · Fakta + angka", slug: "ngobrolin-fakta-angka", type: "carousel" as const },
    { id: "tmpl_nk_fakta_gelembung", name: "Ngobrolin · Fakta foto gelembung", slug: "ngobrolin-fakta-gelembung", type: "carousel" as const },
    { id: "tmpl_nk_dulu_sekarang", name: "Ngobrolin · Dulu vs sekarang", slug: "ngobrolin-dulu-sekarang", type: "carousel" as const },
    { id: "tmpl_nk_carousel_foto", name: "Ngobrolin · Carousel foto", slug: "ngobrolin-carousel-foto", type: "carousel" as const },
    { id: "tmpl_nk_reels_review", name: "Ngobrolin · Cover Reels review", slug: "ngobrolin-reels-review", type: "carousel" as const },
    { id: "tmpl_nk_reels_ngobrol", name: "Ngobrolin · Cover Reels ngobrol bareng", slug: "ngobrolin-reels-ngobrol", type: "carousel" as const },
    { id: "tmpl_nk_reels_kenapa", name: "Ngobrolin · Cover Reels kenapa sih", slug: "ngobrolin-reels-kenapa", type: "carousel" as const },
    // Renders every template builder design (layer_templates); hidden from the template lists.
    { id: "tmpl_layers", name: "Template buatan", slug: "layers", type: "carousel" as const },
    { id: "tmpl_layers_reel", name: "Template buatan (Reels)", slug: "layers-reel", type: "video" as const },
    { id: "tmpl_mokultur_news_poster_images", name: "News Poster", slug: "mokultur-news-poster-images", type: "carousel" as const },
    { id: "tmpl_mokultur_cinema_images", name: "Cinema", slug: "mokultur-cinema-images", type: "carousel" as const },
    { id: "tmpl_mokultur_notes_images", name: "Editorial Notes", slug: "mokultur-notes-images", type: "carousel" as const },
    { id: "tmpl_mokultur_reels_card", name: "Reels Card", slug: "mokultur-reels-card", type: "video" as const },
    { id: "tmpl_mokultur_white_reels", name: "Classic White (Reels)", slug: "mokultur-white", type: "video" as const },
    { id: "tmpl_mokultur_white_images", name: "Classic White (Images)", slug: "mokultur-white-images", type: "carousel" as const },
    { id: "tmpl_mokultur_spotlight_images", name: "Pop Culture Spotlight Images", slug: "mokultur-spotlight-images", type: "carousel" as const },
    { id: "tmpl_mokultur_news_new_images", name: "News New", slug: "mokultur-news-new-images", type: "carousel" as const },
    { id: "tmpl_mokultur_fact_card_images", name: "Kartu Fakta", slug: "mokultur-fact-card-images", type: "carousel" as const },
    { id: "tmpl_pop_culture_spotlight_reels", name: "Pop Culture Spotlight", slug: "pop-culture-spotlight", type: "video" as const },
    { id: "tmpl_culture_collage_reels", name: "Culture Collage", slug: "culture-collage", type: "video" as const },
    { id: "tmpl_news_headline_atas", name: "Berita: Headline Atas (News Reel)", slug: "berita-headline-atas", type: "video" as const },
    { id: "tmpl_news_breaking_bar", name: "Berita: Breaking News Bar", slug: "breaking-news-bar", type: "video" as const },
    { id: "tmpl_news_split_card", name: "Berita: Split Editorial", slug: "split-editorial", type: "video" as const },
    { id: "tmpl_news_cinematic", name: "Berita: Fullscreen Cinematic", slug: "fullscreen-cinematic", type: "video" as const },
    { id: "tmpl_news_post_portrait", name: "Berita: Feed Post 4:5", slug: "berita-post-portrait", type: "carousel" as const },
    // 0018: the music layouts (their design comes from music-layouts.ts).
    { id: "tmpl_music_now_playing", name: "Music Now Playing", slug: "music-now-playing", type: "video" as const },
    { id: "tmpl_music_big_lyrics", name: "Music Big Lyrics", slug: "music-big-lyrics", type: "video" as const },
    { id: "tmpl_music_vinyl", name: "Music Vinyl", slug: "music-vinyl", type: "video" as const },
    { id: "tmpl_music_anime_credit", name: "Music Anime Credit", slug: "music-anime-credit", type: "video" as const },
    { id: "tmpl_music_lyric_meaning", name: "Music Lyric Meaning", slug: "music-lyric-meaning", type: "video" as const },
    // 0019: Reels Quote, Compare and Facts (their design comes from reels-designs.ts).
    { id: "tmpl_reels_quote", name: "Reels Quote", slug: "reels-quote", type: "video" as const },
    { id: "tmpl_reels_compare", name: "Reels Compare", slug: "reels-compare", type: "video" as const },
    { id: "tmpl_reels_facts", name: "Reels Facts", slug: "reels-facts", type: "video" as const },
    // 0020: Ranking List (its design comes from ranking-list.ts).
    { id: "tmpl_ranking_list_images", name: "Ranking List", slug: "ranking-list-images", type: "carousel" as const },
  ];

  for (const nt of newsTemplates) {
    const existing = await db
      .select()
      .from(schema.templates)
      .where(eq(schema.templates.id, nt.id))
      .limit(1);

    if (existing.length === 0) {
      await db.insert(schema.templates).values({
        id: nt.id,
        name: nt.name,
        slug: nt.slug,
        type: nt.type,
        version: 1,
        renderer: nt.type === "video" && !nt.id.startsWith("tmpl_music_") && !nt.id.startsWith("tmpl_reels_") && nt.id !== "tmpl_layers_reel" ? "remotion" : "html",
        defaultConfig: nt.id.startsWith("tmpl_music_") || nt.id.startsWith("tmpl_reels_") ? { width: 1080, height: 1920, aspectRatio: "9:16", layoutStyle: nt.slug }
          : nt.id === "tmpl_mokultur_white_reels"
          ? { width: 1080, height: 1920, aspectRatio: "9:16", layoutStyle: "mokultur-white", headlineLetterSpacing: -3, mediaScale: 1.5 }
          : nt.id === "tmpl_news_split_card"
          ? { width: 1080, height: 1920, aspectRatio: "9:16", layoutStyle: "split", headlineSize: 60, headlineLineHeight: 1.05, mediaFit: "blur-backdrop", mediaScale: 1.4, cardBg: "#0F172A" }
          : nt.id === "tmpl_mokultur_news_new_images" || nt.id === "tmpl_ranking_list_images"
          ? { width: 1080, height: 1350, aspectRatio: "4:5", imageMode: "single", variantId: "classic" }
          : { width: 1080, height: nt.type === "video" ? 1920 : 1350 },
        schema: nt.id === "tmpl_mokultur_news_new_images" || nt.id === "tmpl_ranking_list_images" ? { slideTypes: ["cover"] } : {},
        isActive: true,
      });
    }
  }
  console.log("Seeded News templates.");

  // 4. Mokultur's template defaults start from the catalogue defaults (as migration 0016 does).
  for (const template of await db.select({ id: schema.templates.id, defaultConfig: schema.templates.defaultConfig }).from(schema.templates)) {
    await db.insert(schema.workspaceTemplates).values({ workspaceId: DEFAULT_WORKSPACE.id, templateId: template.id, defaultConfig: template.defaultConfig || {}, isEnabled: true, displayName: MOKULTUR_TEMPLATE_NAMES[template.id] ?? null })
      .onDuplicateKeyUpdate({ set: { templateId: template.id } });
  }

  console.log("Database seeding completed successfully.");
  await poolConnection.end();
}

seed().catch((err) => {
  console.error("Seeding failed:", err);
  process.exit(1);
});
