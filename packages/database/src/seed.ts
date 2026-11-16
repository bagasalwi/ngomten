import { db, schema, poolConnection } from "./index";

/**
 * Development seed for a new, empty database: one App Admin who can sign in, the Mokultur
 * workspace and its caption profile. The templates come from scripts/seed-templates.ts
 * (`bun run db:seed` at the repository root runs both). Never run it on a database with real data.
 *
 *   INITIAL_ADMIN_PASSWORD   required, at least 16 characters
 *   INITIAL_ADMIN_USERNAME   default "admin"
 *   INITIAL_ADMIN_EMAIL      default "admin@example.com"
 *   INITIAL_ADMIN_NAME       default "Admin"
 */
const MOKULTUR_BRAND = {
  primaryLogoUrl: "/logos/logo-mokultur.png", primaryLogoName: "Mokultur", secondaryLogoUrl: "/logos/logo-ngobrolin.png", secondaryLogoName: "Ngobrolin Kultur",
  socialFooterUrl: "/logos/footer-mokultur.png", instagram: "@mokultur", website: "mokultur.com", tiktok: "@mokultur", youtube: "", x: "",
  watermark: "MOKULTUR", byline: "Mokultur", tagline: "MOKULTUR NEWS", category: "Know Your Culture", accent: "#AD171C", ink: "#000000", highlight: "#F1FF32",
};
const DEFAULT_WORKSPACE = { id: "ws_mokultur", name: "Mokultur", slug: "mokultur", brand: MOKULTUR_BRAND };
import { eq } from "drizzle-orm";

async function seed() {
  console.log("Seeding Mokusocial database...");

  const initialAdminPassword = process.env.INITIAL_ADMIN_PASSWORD;
  if (!initialAdminPassword || initialAdminPassword.length < 16) {
    throw new Error("INITIAL_ADMIN_PASSWORD must contain at least 16 characters");
  }

  // 1. The App Admin (users.role "admin"). Left alone when that username already exists.
  const username = (process.env.INITIAL_ADMIN_USERNAME || "admin").trim().toLowerCase();
  const email = (process.env.INITIAL_ADMIN_EMAIL || "admin@example.com").trim().toLowerCase();
  let [admin] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.username, username)).limit(1);
  if (!admin) {
    admin = { id: `usr_${username.replace(/[^a-z0-9]+/g, "_")}` };
    const passwordHash = await Bun.password.hash(initialAdminPassword, { algorithm: "argon2id" });
    await db.insert(schema.users).values({ id: admin.id, email, username, passwordHash, name: (process.env.INITIAL_ADMIN_NAME || "Admin").trim(), role: "admin" });
    console.log(`Seeded App Admin "${username}".`);
  }

  // 1b. The Mokultur workspace, with the App Admin as its admin.
  const [existingWorkspace] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, DEFAULT_WORKSPACE.id)).limit(1);
  if (!existingWorkspace) {
    await db.insert(schema.workspaces).values({ ...DEFAULT_WORKSPACE });
    console.log("Seeded Mokultur workspace.");
  }
  await db.insert(schema.workspaceMembers).values({ workspaceId: DEFAULT_WORKSPACE.id, userId: admin.id, role: "admin" })
    .onDuplicateKeyUpdate({ set: { role: "admin" } });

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

  console.log("Database seeding completed successfully.");
  await poolConnection.end();
}

seed().catch((err) => {
  console.error("Seeding failed:", err);
  process.exit(1);
});
