import { json, error } from "@sveltejs/kit";
import { CONTENT_ORIGIN_KEY, contentOriginFromMetadata, isContentOrigin } from "@ngomten/shared/src/source-post";
import { setContentOrigin } from "$lib/server/agent-api";
import { contentTypeFromMetadata, isContentTypeId } from "@ngomten/caption-engine";
import { applyContentType, applyIdentityBadge, workspaceBrand, workspaceCaptionRules } from "@ngomten/content-engine";
import type { RequestHandler } from "./$types";
import { db, schema } from "@ngomten/database";
import { WorkIdentitySchema, workIdentityFromMetadata } from "@ngomten/shared";
import { contentEngine } from "@ngomten/content-engine";
import { and, eq, desc, asc, inArray } from "drizzle-orm";
import { loadContentBrief } from "$lib/server/content-brief";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { listDownloads } from "$lib/server/content-downloads";
import { contentPipeline } from "$lib/server/content-pipeline";
import { activityContext } from "$lib/server/activity-context";
import { actorDetails, actorOf } from "$lib/server/actor";
import { displayTitle } from "@ngomten/shared";
import { thumbnailAssetIds } from "$lib/server/content-thumbnails";
import { contentUsage, syncContentTitle, trashContent, TRASH_DAYS } from "@ngomten/content-engine";

export const GET: RequestHandler = async ({ params, locals }) => {
  const content = await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);

  const outputs = await db
    .select()
    .from(schema.contentOutputs)
    .where(eq(schema.contentOutputs.contentId, params.id))
    .orderBy(desc(schema.contentOutputs.createdAt));

  const assets = await db
    .select()
    .from(schema.mediaAssets)
    .where(eq(schema.mediaAssets.contentId, params.id))
    .orderBy(desc(schema.mediaAssets.createdAt));

  const captions = await db
    .select()
    .from(schema.captions)
    .where(eq(schema.captions.contentId, params.id))
    .orderBy(desc(schema.captions.createdAt));

  const metadata = await db
    .select()
    .from(schema.contentMetadata)
    .where(eq(schema.contentMetadata.contentId, params.id));

  const approvals = await db
    .select()
    .from(schema.approvals)
    .where(eq(schema.approvals.contentId, params.id))
    .orderBy(desc(schema.approvals.approvedAt));

  const publications = await db
    .select()
    .from(schema.publications)
    .where(eq(schema.publications.contentId, params.id))
    .orderBy(desc(schema.publications.createdAt));

  const auditLogs = await db
    .select()
    .from(schema.auditLogs)
    .where(eq(schema.auditLogs.entityId, params.id))
    .orderBy(desc(schema.auditLogs.createdAt));

  const safeVideoFilename = (content.title || "").replace(/\.mp4$/i, "")
    .normalize("NFKC")
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "")
    .slice(0, 180)
    .trim();
  const namedAssets = assets.map((asset) => asset.role === "render" && (asset.type === "video" || asset.mimeType?.includes("video"))
    ? { ...asset, originalFilename: `${safeVideoFilename || `video-${asset.outputId || asset.id}`}.${asset.mimeType === "video/webm" ? "webm" : "mp4"}` }
    : asset);

  // Bedah fills pages in the background: the page's poll takes the slides and the brief too.
  const slides = outputs.length ? await db.select().from(schema.carouselSlides).where(inArray(schema.carouselSlides.outputId, outputs.map((output) => output.id))).orderBy(asc(schema.carouselSlides.position)) : [];
  const brief = await loadContentBrief(params.id);
  // Server renders still running: their progress (0–100), for "Merender video… 62%".
  const rendering = outputs.filter((output) => output.status === "rendering").map((output) => output.id);
  const renderProgress = rendering.length
    ? Object.fromEntries((await db.select({ outputId: schema.renders.outputId, progress: schema.renders.progress, createdAt: schema.renders.createdAt })
      .from(schema.renders).where(and(inArray(schema.renders.outputId, rendering), eq(schema.renders.status, "rendering"))).orderBy(asc(schema.renders.createdAt)))
      .map((row) => [row.outputId, row.progress]))
    : {};
  // Download (0044): newest first, each with whether the file is still the output's current render.
  const downloads = await listDownloads(params.id, outputs);
  return json({
    // displayTitle: the name to show (a placeholder while title is null); pipelineStage: the step.
    // thumbAssetId: /api/assets/<id>/thumbnail, as in the content list (null before there is media).
    content: { ...content, displayTitle: displayTitle(content), thumbAssetId: (await thumbnailAssetIds([content.id])).get(content.id) ?? null, ...contentPipeline({ content, outputs, captions, publications, downloads, auditLogs }) },
    outputs,
    // Identitas (the caption panel's first card), as the editor reads it from the metadata.
    workIdentity: workIdentityFromMetadata(metadata),
    renderProgress,
    downloads,
    slides,
    brief,
    assets: namedAssets,
    captions,
    metadata,
    approvals,
    publications,
    auditLogs,
    // Riwayat aktivitas: actor names and the entries already undone.
    activity: await activityContext(auditLogs),
  });
};

// PATCH { title? (a name: locks it; null: follow the headline again), titleLocked?, context?,
//   contentStatus?, workIdentity?, contentType?, origin? (alias contentOrigin) } — each change is
//   audited with the value before and after and who made it (a person or an API token).
export const PATCH: RequestHandler = async ({ params, request, locals }) => {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw error(400, "Body harus berupa objek.");
  const { workspace } = requireWorkspace(locals);
  await contentInWorkspace(params.id, workspace.id);
  const actor = actorOf(locals);
  const identity = body.workIdentity === undefined ? undefined : WorkIdentitySchema.safeParse(body.workIdentity);
  if (body.contentType !== undefined && !isContentTypeId(body.contentType)) throw error(400, "Tipe konten tidak dikenal.");
  if (identity && !identity.success) throw error(400, "Identitas karya tidak valid (entityType: anime, film, series, music, game, person, event, general).");
  const origin = body.origin ?? body.contentOrigin;
  if (origin !== undefined && !isContentOrigin(origin)) throw error(400, "origin (Asal konten) harus resmi, fan_made, ai_generated, atau tidak_jelas.");
  const metadataBefore = (identity?.success || body.contentType !== undefined || origin !== undefined)
    ? await db.select({ key: schema.contentMetadata.key, value: schema.contentMetadata.value, sourceName: schema.contentMetadata.sourceName, createdAt: schema.contentMetadata.createdAt }).from(schema.contentMetadata).where(eq(schema.contentMetadata.contentId, params.id))
    : [];
  if (identity?.success) {
    const previous = Object.fromEntries(metadataBefore.filter((row) => row.sourceName === "manual" && !["content_type", CONTENT_ORIGIN_KEY].includes(row.key)).map((row) => [row.key, row.value]));
    await contentEngine.saveWorkIdentity(params.id, identity.data);
    // The second badge (Anime / Film) on designs still showing the brand's default category.
    await applyIdentityBadge(params.id, identity.data.entityType, await workspaceBrand(workspace.id)).catch((cause) => console.warn("[content] identity badge not synced:", cause));
    await contentEngine.logAudit("content.identity_changed", "content", params.id, actor.userId, { before: previous, after: identity.data, ...actorDetails(actor) });
  }
  // Tipe konten: stored, and the designs' tagline follows the type while it is still a default.
  if (body.contentType !== undefined) {
    const previous = contentTypeFromMetadata(metadataBefore);
    const { presets } = await workspaceCaptionRules(workspace.id);
    await applyContentType(params.id, body.contentType, presets, await workspaceBrand(workspace.id));
    if (previous !== body.contentType) await contentEngine.logAudit("content.type_changed", "content", params.id, actor.userId, { before: { contentType: previous }, after: { contentType: body.contentType }, ...actorDetails(actor) });
  }
  // "Asal konten" (resmi, fan made, AI-generated, tidak jelas): the person's choice, newest row wins.
  if (origin !== undefined) {
    const previous = contentOriginFromMetadata(metadataBefore as any)?.origin ?? null;
    await setContentOrigin(params.id, origin);
    if (previous !== origin) await contentEngine.logAudit("content.origin_changed", "content", params.id, actor.userId, { before: { origin: previous }, after: { origin }, ...actorDetails(actor) });
  }
  const updates: Record<string, unknown> = {};
  // Ganti nama: a name a person gives stays (title_locked) until they let it follow the headline
  // again ({ titleLocked: false } or { title: null }).
  let unlock = false;
  if (typeof body.title === "string" && body.title.trim()) {
    updates.title = body.title.replace(/\s+/g, " ").trim().slice(0, 512);
    updates.titleLocked = true;
  } else if (body.title === null || body.titleLocked === false) {
    updates.titleLocked = false;
    unlock = true;
  } else if (body.title !== undefined) {
    throw error(400, "title harus berupa teks, atau null untuk mengikuti judul video.");
  }
  if (typeof body.context === "string") updates.context = body.context.trim() || null;
  if (typeof body.contentStatus === "string") updates.contentStatus = body.contentStatus;
  const [before] = await db.select({ title: schema.contents.title, titleLocked: schema.contents.titleLocked }).from(schema.contents).where(eq(schema.contents.id, params.id)).limit(1);
  await db
    .update(schema.contents)
    .set({
      ...updates,
      updatedAt: new Date(),
    })
    .where(eq(schema.contents.id, params.id));
  if (unlock) await syncContentTitle(params.id);
  if (updates.title !== undefined || unlock) {
    await contentEngine.logAudit("content.renamed", "content", params.id, actor.userId, {
      before: { title: before?.title ?? null, titleLocked: Boolean(before?.titleLocked) },
      after: unlock ? { titleLocked: false } : { title: updates.title, titleLocked: true },
      ...actorDetails(actor),
    });
  }

  const [updated] = await db
    .select()
    .from(schema.contents)
    .where(eq(schema.contents.id, params.id));

  return json({ content: updated ? { ...updated, displayTitle: displayTitle(updated) } : updated });
};

/**
 * Hapus → Tempat sampah (soft delete, 0045): restorable for 30 days (POST …/restore), then purged.
 * - A content that was downloaded or went live is refused (409 ContentInUse) unless ?force=1.
 * - ?hard=1 deletes for good at once (with its outputs and files): workspace admins only.
 */
export const DELETE: RequestHandler = async ({ params, locals, url }) => {
  const { workspace, membership } = requireWorkspace(locals);
  const flag = (name: string) => ["1", "true"].includes(url.searchParams.get(name) || "");
  const hard = flag("hard");
  const force = flag("force");
  if (hard && membership.role !== "admin") throw error(403, { error: "Forbidden", message: "Hapus permanen hanya untuk admin workspace. Konten bisa dipindahkan ke Tempat sampah." } as App.Error);
  const content = await contentInWorkspace(params.id, workspace.id, { deleted: hard ? "include" : "exclude" });
  const actor = actorOf(locals);
  // A content already in Tempat sampah was confirmed once; deleting it for good needs no second force.
  if (!force && !content.deletedAt) {
    const usage = await contentUsage(content.id);
    if (usage.downloads || usage.published) {
      const what = [usage.published ? "sudah diposting" : "", usage.downloads ? "sudah di-download" : ""].filter(Boolean).join(" dan ");
      return json({ error: "ContentInUse", message: `Konten ini ${what}. Kirim force=1 untuk tetap menghapusnya.`, ...usage }, { status: 409 });
    }
  }
  if (hard) {
    await contentEngine.deleteContent(content.id);
    // The content's own history goes with it; the workspace keeps who deleted what.
    await contentEngine.logAudit("content.purged", "workspace", workspace.id, actor.userId, { contentId: content.id, title: content.title, forced: force, ...actorDetails(actor) });
    return json({ success: true, deleted: "hard", message: "Konten dihapus permanen." });
  }
  await trashContent(content.id, actor.userId, { title: content.title, forced: force, ...actorDetails(actor) });
  return json({ success: true, deleted: "soft", purgeAfterDays: TRASH_DAYS, message: `Konten dipindahkan ke Tempat sampah. Bisa dipulihkan selama ${TRASH_DAYS} hari.` });
};
