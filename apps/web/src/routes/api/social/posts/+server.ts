import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { LIMITS, rateLimited } from "$lib/server/rate-limit";
import { requireSecrets } from "$lib/server/social-logins";
import { createPost, listPosts, PostInputError } from "$lib/server/social-posts";
import { SOCIAL_PLATFORMS, type SocialPlatform } from "@mokusocial/publishing/src/rules";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { isPlaceholderCaption } from "@mokusocial/shared";
import { blockingIssues, publishReadiness } from "$lib/output-readiness";
import { originInfoFor } from "$lib/server/output-origin";

const KINDS = ["photo", "carousel", "video", "reels", "story"];

/** Posts of the workspace, newest first, with each target's status. */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  return json({ posts: await listPosts(workspace.id) });
};

/**
 * A new post { caption, outputId? | uploads?, instagramKind?, targets: [{ platform, options }], scheduledAt? (ISO) }.
 * Checked against each platform's limits first; then queued (now, or at scheduledAt).
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  requireSecrets();
  if (rateLimited(`social-post:${user.id}`, LIMITS.socialPost)) return json({ error: "Terlalu banyak post dalam satu jam. Coba lagi nanti." }, { status: 429 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Isi post tidak lengkap." }, { status: 400 });
  const targets = Array.isArray(body.targets) ? body.targets.filter((t: any) => SOCIAL_PLATFORMS.includes(t?.platform)).map((t: any) => ({
    platform: t.platform as SocialPlatform,
    options: t.options && typeof t.options === "object" && !Array.isArray(t.options) ? t.options : {},
  })) : [];
  const scheduledAt = typeof body.scheduledAt === "string" && body.scheduledAt ? new Date(body.scheduledAt) : null;
  if (scheduledAt && Number.isNaN(scheduledAt.getTime())) return json({ error: "Waktu jadwal tidak valid." }, { status: 400 });
  // Never sample text as if final (P0-3): the template caption anywhere; from an output, also an
  // empty caption and the design's sample headline or credit.
  const caption = typeof body.caption === "string" ? body.caption.slice(0, 2200) : "";
  if (isPlaceholderCaption(caption)) return json({ error: "Caption masih teks templat, bukan tulisan AI. Buat caption baru di panel Caption." }, { status: 409 });
  if (typeof body.outputId === "string" && body.outputId) {
    const [output] = await db.select({ type: schema.contentOutputs.type, templateId: schema.contentOutputs.templateId, config: schema.contentOutputs.config, contentId: schema.contentOutputs.contentId, workspaceId: schema.contents.workspaceId })
      .from(schema.contentOutputs).innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
      .where(eq(schema.contentOutputs.id, body.outputId)).limit(1);
    if (output && output.workspaceId === workspace.id) {
      const slides = output.type === "carousel" ? await db.select({ content: schema.carouselSlides.content }).from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, body.outputId)) : [];
      const issues = blockingIssues(publishReadiness(output, slides, caption, await originInfoFor(output.contentId)));
      if (issues.length) return json({ error: issues[0].message, issues }, { status: 409 });
    }
  }
  try {
    const post = await createPost(workspace.id, user.id, {
      caption: typeof body.caption === "string" ? body.caption.slice(0, 2200) : "",
      instagramKind: KINDS.includes(body.instagramKind) ? body.instagramKind : undefined,
      outputId: typeof body.outputId === "string" ? body.outputId : undefined,
      uploads: Array.isArray(body.uploads) ? body.uploads.filter((u: any) => typeof u?.storageKey === "string").slice(0, 20).map((u: any) => ({ storageKey: u.storageKey, mimeType: String(u.mimeType || "") })) : undefined,
      targets,
      scheduledAt,
    });
    return json({ post }, { status: 201 });
  } catch (error) {
    if (error instanceof PostInputError) return json({ error: error.message, problems: error.problems }, { status: 400 });
    throw error;
  }
};
