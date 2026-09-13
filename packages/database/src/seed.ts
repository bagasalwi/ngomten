import { db, schema, poolConnection } from "./index";
import { eq } from "drizzle-orm";

async function seed() {
  console.log("Seeding Mokusocial database...");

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
    const passwordHash = await Bun.password.hash("Bagas1998@@", { algorithm: "argon2id" });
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

  // 2. Seed MOKULTUR CAPTION profile (Section 31-34)
  const existingProfile = await db
    .select()
    .from(schema.captionProfiles)
    .where(eq(schema.captionProfiles.slug, "mokultur-caption"))
    .limit(1);

  const mokulturSystemPrompt = `Trigger: MOKULTUR CAPTION

Generate an Indonesian social media caption using the following format.

1. Headline
Use Markdown ##.
Create a complete and attractive headline targeted toward readers who understand the subject context.

2. Hook
Write an opening paragraph that is engaging, relatable, and connected directly to the context.

3. Main Paragraph
Provide a very concise combination of analysis and synopsis.
Never use the phrase "Secara Analitis" or label the paragraph as analysis.

4. Metadata
Do not add a "Data Teknis" heading.
Use:
Anime/Film: [Title]
Studio: [Studio]
Genre/Status: [Category]
Release: [Date]

When metadata such as studio or release date is unknown, use verified metadata provided by the research layer. Do not fabricate information.

5. Engagement
Write one short interactive question for followers.
Do not write "Engagement:".

6. Copyright
Include complete copyright or source attribution when available.
Example:
© Matsuki Ikka / Shogakukan / Nippon Sangoku Production Committee
© Eiichiro Oda / Shueisha
© Tomorrow Studios / Netflix
Never fabricate copyright attribution.

7. Disclaimer
Before hashtags always add exactly:
This content is for informational and entertainment purposes only.

8. Hashtags
Generate exactly 5 relevant hashtags.
All hashtags must use lowercase letters.

Style:
Santai, Nostalgik, Modern, Melankolis, Detail, Tidak terlalu formal.
Never use the em dash character "—".`;

  if (existingProfile.length === 0) {
    await db.insert(schema.captionProfiles).values({
      id: "cap_prof_mokultur",
      name: "MOKULTUR CAPTION",
      slug: "mokultur-caption",
      trigger: "MOKULTUR CAPTION",
      description: "Editorial caption tone for Mokultur social media with verified metadata, disclaimer, and 5 hashtags",
      language: "id",
      systemPrompt: mokulturSystemPrompt,
      formatInstruction: "Markdown ## Headline, Hook, Body, Technical metadata without header, Engagement question, Copyright, Exact Disclaimer, 5 lowercase hashtags",
      styleInstruction: "Santai, Nostalgik, Modern, Melankolis, Detail, Tidak terlalu formal. Strictly no em dash '—'.",
      footerInstruction: "This content is for informational and entertainment purposes only.",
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
      name: "Mokultur Editorial V1",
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
      name: "Mokultur Reel V1",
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
    { id: "tmpl_mokultur_white_reels", name: "Mokultur Classic White Reels (1080x1920)", slug: "mokultur-white", type: "video" as const },
    { id: "tmpl_news_headline_atas", name: "Berita: Headline Atas (News Reel)", slug: "berita-headline-atas", type: "video" as const },
    { id: "tmpl_news_breaking_bar", name: "Berita: Breaking News Bar", slug: "breaking-news-bar", type: "video" as const },
    { id: "tmpl_news_split_card", name: "Berita: Split Editorial", slug: "split-editorial", type: "video" as const },
    { id: "tmpl_news_cinematic", name: "Berita: Fullscreen Cinematic", slug: "fullscreen-cinematic", type: "video" as const },
    { id: "tmpl_news_post_portrait", name: "Berita: Feed Post 4:5", slug: "berita-post-portrait", type: "carousel" as const },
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
        renderer: nt.type === "video" ? "remotion" : "html",
        defaultConfig: { width: 1080, height: nt.type === "video" ? 1920 : 1350 },
        schema: {},
        isActive: true,
      });
    }
  }
  console.log("Seeded News templates.");

  // 4. Seed sample social accounts
  const existingAccounts = await db.select().from(schema.socialAccounts);
  if (existingAccounts.length === 0) {
    await db.insert(schema.socialAccounts).values([
      {
        id: "soc_instagram_mokultur",
        platform: "instagram",
        displayName: "Mokultur Instagram (@mokultur)",
        externalAccountId: "ig_mokultur_official",
        credentialData: JSON.stringify({ token: "mock_ig_token_secured" }),
        isActive: true,
      },
      {
        id: "soc_facebook_mokultur",
        platform: "facebook",
        displayName: "Mokultur Media Facebook Page",
        externalAccountId: "fb_mokultur_official",
        credentialData: JSON.stringify({ token: "mock_fb_token_secured" }),
        isActive: true,
      },
      {
        id: "soc_tiktok_mokultur",
        platform: "tiktok",
        displayName: "Mokultur TikTok (@mokultur)",
        externalAccountId: "tt_mokultur_official",
        credentialData: JSON.stringify({ token: "mock_tt_token_secured" }),
        isActive: true,
      },
    ]);
    console.log("Seeded social accounts.");
  }

  console.log("Database seeding completed successfully.");
  await poolConnection.end();
}

seed().catch((err) => {
  console.error("Seeding failed:", err);
  process.exit(1);
});
