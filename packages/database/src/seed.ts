import { db, schema, poolConnection } from "./index";
import { eq } from "drizzle-orm";
import { STARTER_CAPTION_PROFILE } from "../../caption-engine/src/index";

/**
 * Seed for a new, empty database: one App Admin who can sign in, a first workspace with an empty
 * brand (the setup wizard fills it in) and the starter caption profile. The templates come from
 * scripts/seed-templates.ts (`bun run db:seed` at the repository root runs both); the workspace id
 * matches the starter list in seeds/templates.json. Never run it on a database with real data.
 *
 *   INITIAL_ADMIN_PASSWORD   required, at least 16 characters
 *   INITIAL_ADMIN_USERNAME   default "admin"
 *   INITIAL_ADMIN_EMAIL      default "admin@example.com"
 *   INITIAL_ADMIN_NAME       default "Admin"
 *   INITIAL_WORKSPACE_NAME   default "Workspace saya"
 */
const WORKSPACE_ID = "ws_utama";
const workspaceName = (process.env.INITIAL_WORKSPACE_NAME || "Workspace saya").trim().slice(0, 120) || "Workspace saya";
const workspaceSlug = workspaceName.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "utama";

async function seed() {
  console.log("Seeding Ngomten database...");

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

  // 1b. The first workspace, with the App Admin as its admin.
  const [existingWorkspace] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, WORKSPACE_ID)).limit(1);
  if (!existingWorkspace) {
    await db.insert(schema.workspaces).values({ id: WORKSPACE_ID, name: workspaceName, slug: workspaceSlug, brand: null });
    console.log(`Seeded workspace "${workspaceName}".`);
  }
  await db.insert(schema.workspaceMembers).values({ workspaceId: WORKSPACE_ID, userId: admin.id, role: "admin" })
    .onDuplicateKeyUpdate({ set: { role: "admin" } });

  // 2. The starter caption profile (the same one a workspace made in the app gets).
  const [existingProfile] = await db.select({ id: schema.captionProfiles.id }).from(schema.captionProfiles)
    .where(eq(schema.captionProfiles.workspaceId, WORKSPACE_ID)).limit(1);
  if (!existingProfile) {
    const { name, slug, description, trigger, language, systemPrompt, formatInstruction, styleInstruction, footerInstruction, disclaimer } = STARTER_CAPTION_PROFILE;
    await db.insert(schema.captionProfiles).values({
      id: "cap_prof_utama", workspaceId: WORKSPACE_ID, name, slug, trigger, description, language, systemPrompt,
      formatInstruction, styleInstruction, footerInstruction, disclaimer, version: 1, isActive: true,
    });
    console.log(`Seeded caption profile "${name}".`);
  }

  console.log("Database seeding completed successfully.");
  await poolConnection.end();
}

seed().catch((err) => {
  console.error("Seeding failed:", err);
  process.exit(1);
});
