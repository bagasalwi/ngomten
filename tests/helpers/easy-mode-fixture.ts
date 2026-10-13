/**
 * A disposable workspace for the easy-mode end-to-end test (preview/test database only):
 * a creator and a workspace admin, four enabled templates (Classic White reels, Highlight,
 * Single Image, Classic White images) and the rest of the defaults disabled, the brand of the
 * first workspace, and two processed contents as the worker leaves them: a video upload with a
 * Classic White reel and a caption, and an image upload with a Single Image output.
 *
 * Seed by hand for screenshots (prints ids and session tokens; remove with --cleanup <token>):
 *   bun --env-file=.env.preview tests/helpers/easy-mode-fixture.ts
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isDisposableDatabase } from "./db-guard";

export const EASY_ENABLED_TEMPLATES = ["tmpl_mokultur_white_reels", "tmpl_mokultur_highlight", "tmpl_mokultur_single_image", "tmpl_mokultur_white_images"] as const;
export const EASY_DISABLED_TEMPLATES = ["tmpl_mokultur_news_poster_images", "tmpl_mokultur_news_new_images", "tmpl_mokultur_fact_card_images", "tmpl_mokultur_reels_card", "tmpl_mokultur_music_lyrics"] as const;

export interface EasyFixture {
  token: string;
  workspaceId: string;
  creator: { id: string; session: string };
  admin: { id: string; session: string };
  video: { contentId: string; outputId: string; headline: string };
  image: { contentId: string; outputId: string; slideId: string };
  /** A two-page Classic White carousel on the image content (cover + text page). */
  carousel: { outputId: string; slideIds: string[] };
  storageKeys: string[];
  cleanup(): Promise<void>;
}

async function run(command: string[]) {
  const proc = Bun.spawn(command, { stdout: "ignore", stderr: "pipe" });
  if (await proc.exited !== 0) throw new Error(`${command[0]} failed: ${await new Response(proc.stderr).text()}`);
}

export async function seedEasyFixture(token = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`): Promise<EasyFixture> {
  if (!isDisposableDatabase()) throw new Error("Refusing: DATABASE_URL must name a *_test or *_preview database.");
  const { db, schema } = await import("../../packages/database/src");
  const { and, asc, eq, inArray } = await import("drizzle-orm");
  const { contentEngine } = await import("../../packages/content-engine/src");
  const { getStorageProvider, StoragePath } = await import("../../packages/storage/src");
  const admin = await import("../../apps/web/src/lib/server/workspace-admin");
  const { createSessionToken } = await import("../../apps/web/src/lib/server/auth");
  const { buildImageOutputInput } = await import("../../apps/web/src/lib/server/output-plan");
  const storage = getStorageProvider();
  const storageKeys: string[] = [];

  const workspace = await admin.createWorkspace({ name: `Easy Test ${token}`, slug: `easy-test-${token}` });
  // The first workspace's brand (logos and handles), so previews look like a real media.
  const [first] = await db.select({ brand: schema.workspaces.brand }).from(schema.workspaces).orderBy(asc(schema.workspaces.createdAt)).limit(1);
  if (first?.brand) await db.update(schema.workspaces).set({ brand: first.brand }).where(eq(schema.workspaces.id, workspace.id));
  await db.update(schema.workspaceTemplates).set({ isEnabled: false }).where(and(eq(schema.workspaceTemplates.workspaceId, workspace.id), inArray(schema.workspaceTemplates.templateId, [...EASY_DISABLED_TEMPLATES])));
  const present = await db.select({ templateId: schema.workspaceTemplates.templateId }).from(schema.workspaceTemplates).where(eq(schema.workspaceTemplates.workspaceId, workspace.id));
  const missing = EASY_ENABLED_TEMPLATES.filter((id) => !present.some((row) => row.templateId === id));
  if (missing.length) await db.insert(schema.workspaceTemplates).values(missing.map((templateId, index) => ({ workspaceId: workspace.id, templateId, defaultConfig: {}, isEnabled: true, sort: 10 + index })));

  const users = { creator: `usr_easy_creator_${token}`, admin: `usr_easy_admin_${token}` };
  for (const [role, id] of Object.entries(users)) {
    await db.insert(schema.users).values({ id, email: `${id}@example.test`, username: id, name: role === "creator" ? "Kreator Easy" : "Admin Easy", role: "editor" });
    await admin.setMember(workspace.id, id, role === "creator" ? "creator" : "admin");
  }
  const session = (id: string, name: string) => createSessionToken({ id, username: id, name, email: `${id}@example.test`, role: "editor", sessionVersion: 1 }, 0.1);

  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "easy-fixture-"));
  try {
    // --- Video upload, processed: source clip, caption, Classic White reel ---
    const mp4 = path.join(tmp, "clip.mp4");
    await run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=1280x720:r=30:d=3", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", mp4]);
    const headline = "Trailer kedua Frieren musim 2 **resmi dirilis**";
    const { content: video } = await contentEngine.createContent({
      workspaceId: workspace.id, sourceType: "upload", sourceKey: `upload:easy-video-${token}`, title: "Trailer kedua Frieren musim 2",
      context: "Trailer kedua anime Frieren musim 2, tayang Januari.", createdBy: users.creator, enqueueProcessing: false,
    });
    const videoKey = StoragePath.sourceMedia(video.id, `easy-clip-${token}.mp4`);
    await storage.putFile(videoKey, mp4, "video/mp4");
    storageKeys.push(videoKey);
    const videoAssetId = `ast_easy_video_${token}`;
    await db.insert(schema.mediaAssets).values({ id: videoAssetId, contentId: video.id, role: "source", type: "video", mimeType: "video/mp4", storageKey: videoKey, originalFilename: "clip.mp4", width: 1280, height: 720, duration: 3 });
    await db.insert(schema.captions).values({
      id: `cap_easy_${token}`, contentId: video.id, inputContext: "Trailer kedua anime Frieren musim 2",
      structuredContent: { headline: "Frieren musim 2 rilis **trailer kedua**", copyright: ["© Kanehito Yamada, Tsukasa Abe / Shogakukan"] },
      renderedContent: "Trailer kedua Frieren musim 2 akhirnya rilis! Perjalanan Frieren berlanjut Januari nanti.\n\n#Frieren #Anime",
      generationMetadata: { usedAI: true, model: "fixture" },
    });
    const videoOutput = await contentEngine.createOutput({
      contentId: video.id, type: "video", name: "Instagram Reel", templateId: "tmpl_mokultur_white_reels",
      config: { layoutStyle: "mokultur-white", headline, category: "Anime", source: "© Kanehito Yamada / Shogakukan", mediaAssetId: videoAssetId, autoGenerated: true },
    });
    await db.update(schema.contents).set({ contentStatus: "editing" }).where(eq(schema.contents.id, video.id));

    // --- Image upload, processed: one picture, Single Image output ---
    const png = path.join(tmp, "picture.png");
    await run(["ffmpeg", "-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=s=1080x1350", "-frames:v", "1", png]);
    const { content: picture } = await contentEngine.createContent({
      workspaceId: workspace.id, sourceType: "upload", sourceKey: `upload:easy-image-${token}`, title: "Poster baru Frieren",
      context: "Poster utama Frieren musim 2.", createdBy: users.creator, enqueueProcessing: false,
    });
    const pngKey = StoragePath.sourceMedia(picture.id, `easy-picture-${token}.png`);
    await storage.putFile(pngKey, png, "image/png");
    storageKeys.push(pngKey);
    const imageAssetId = `ast_easy_image_${token}`;
    await db.insert(schema.mediaAssets).values({ id: imageAssetId, contentId: picture.id, role: "source", type: "image", mimeType: "image/png", storageKey: pngKey, originalFilename: "picture.png", width: 1080, height: 1350 });
    const imageOutput = await contentEngine.createOutput(buildImageOutputInput({
      contentId: picture.id, imageMode: "single", imageTemplateId: "tmpl_mokultur_single_image", sourceAssetIds: [imageAssetId],
      title: "Poster baru Frieren musim 2", summary: "Poster utama", author: "Kreator Easy",
    }) as any);
    await db.update(schema.contents).set({ contentStatus: "editing" }).where(eq(schema.contents.id, picture.id));
    const [slide] = await db.select({ id: schema.carouselSlides.id }).from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, imageOutput.id)).limit(1);
    const carouselOutput = await contentEngine.createOutput(buildImageOutputInput({
      contentId: picture.id, imageMode: "carousel", imageTemplateId: "tmpl_mokultur_white_images", sourceAssetIds: [imageAssetId, imageAssetId],
      title: "Carousel Frieren musim 2", summary: "Halaman kedua",
    }) as any);
    const carouselSlides = await db.select({ id: schema.carouselSlides.id }).from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, carouselOutput.id)).orderBy(asc(schema.carouselSlides.position));

    return {
      token, workspaceId: workspace.id, storageKeys,
      creator: { id: users.creator, session: session(users.creator, "Kreator Easy") },
      admin: { id: users.admin, session: session(users.admin, "Admin Easy") },
      video: { contentId: video.id, outputId: videoOutput.id, headline },
      image: { contentId: picture.id, outputId: imageOutput.id, slideId: slide.id },
      carousel: { outputId: carouselOutput.id, slideIds: carouselSlides.map((row) => row.id) },
      cleanup: () => cleanupEasyFixture(token),
    };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

/** Removes the fixture's workspace (contents, files, memberships) and its two accounts. */
export async function cleanupEasyFixture(token: string) {
  if (!isDisposableDatabase()) throw new Error("Refusing: DATABASE_URL must name a *_test or *_preview database.");
  const { db, schema } = await import("../../packages/database/src");
  const { eq, inArray } = await import("drizzle-orm");
  const admin = await import("../../apps/web/src/lib/server/workspace-admin");
  const [workspace] = await db.select({ id: schema.workspaces.id }).from(schema.workspaces).where(eq(schema.workspaces.slug, `easy-test-${token}`)).limit(1);
  if (workspace) await admin.deleteWorkspace(workspace.id, "cleanup");
  await db.delete(schema.users).where(inArray(schema.users.id, [`usr_easy_creator_${token}`, `usr_easy_admin_${token}`]));
}

if (import.meta.main) {
  const [flag, token] = process.argv.slice(2);
  if (flag === "--cleanup" && token) {
    await cleanupEasyFixture(token);
    console.log(`removed easy-test-${token}`);
  } else {
    const fixture = await seedEasyFixture();
    const { cleanup: _cleanup, ...printable } = fixture;
    console.log(JSON.stringify(printable, null, 2));
  }
  const { poolConnection } = await import("../../packages/database/src");
  await poolConnection.end();
}
