import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { enqueueServerRender } from "$lib/server/agent-api";
import { actorDetails, actorOf } from "$lib/server/actor";
import { db, schema } from "@mokusocial/database";
import { cancelServerRender, contentEngine, workspaceBrand } from "@mokusocial/content-engine";
import { ContentType, JobType, type ClientRenderManifest } from "@mokusocial/shared";
import { eq, asc } from "drizzle-orm";
import { createHash } from "node:crypto";
import { getStorageProvider } from "@mokusocial/storage";
import { imageDesignForTemplate, mergeSlideStyle, rankingCanvasSize, templateRegistry, LAYERS_TEMPLATE_ID, layerDocSize, normalizeLayerDoc } from "@mokusocial/template-engine";

export const POST: RequestHandler = async ({ params, locals, request }) => {
  const { user, workspace } = requireWorkspace(locals);
  await outputInWorkspace(params.id, workspace.id);
  const [output] = await db
    .select()
    .from(schema.contentOutputs)
    .where(eq(schema.contentOutputs.id, params.id))
    .limit(1);

  if (!output) throw error(404, "Output not found");

  // Rendering is never refused for missing or sample text (Bagas, 2 Nov 2026: "Tetap bisa
  // dirender"); the editor lists it and posting waits for it (lib/output-readiness.ts).

  // Videos (and images with IMAGE_RENDER_EXECUTOR=server) render in the worker (agent-api.ts).
  if (output.type === ContentType.VIDEO) {
    const started = await enqueueServerRender(output, actorOf(locals));
    if (started && "conflict" in started) throw error(409, "Video render is already in progress");
    if (started) return json({ mode: "server", jobId: started.jobId, outputId: output.id });
  }

  const slides = output.type === ContentType.CAROUSEL
    ? await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, output.id)).orderBy(asc(schema.carouselSlides.position))
    : [];
  if (output.type === ContentType.CAROUSEL && slides.length === 0) throw error(400, "Output tidak memiliki slide untuk dirender.");

  // Images drawn on the server (IMAGE_RENDER_EXECUTOR=server): the worker's carousel job, like
  // videos, so phones render too and the result never depends on the tab's code.
  if (output.type === ContentType.CAROUSEL && process.env.IMAGE_RENDER_EXECUTOR === "server") {
    const started = await enqueueServerRender(output, actorOf(locals));
    if (started && "conflict" in started) throw error(409, "Render carousel sedang berjalan");
    if (started) return json({ mode: "server", jobId: started.jobId, outputId: output.id });
  }

  const sourceAssets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, output.contentId));
  const inputRevision = createHash("sha256").update(JSON.stringify({
    outputId: output.id,
    updatedAt: output.updatedAt,
    templateId: output.templateId,
    templateVersion: output.templateVersion,
    config: output.config,
    slides: slides.map((slide) => ({ id: slide.id, updatedAt: slide.updatedAt, content: slide.content, styleOverrides: slide.styleOverrides })),
    sources: sourceAssets.map((asset) => ({ id: asset.id, storageKey: asset.storageKey, metadata: asset.metadata })),
  })).digest("hex");

  const idempotencyKey = request.headers.get("x-render-idempotency-key");
  const [existingAttempt] = idempotencyKey
    ? await db.select().from(schema.renders).where(eq(schema.renders.inputRevision, `${output.id}:${idempotencyKey}`)).limit(1)
    : [];
  if (existingAttempt && existingAttempt.status !== "failed" && existingAttempt.status !== "cancelled") {
    const manifest = existingAttempt.input as unknown as ClientRenderManifest;
    return json({ mode: "client", renderId: existingAttempt.id, outputId: output.id, manifest });
  }

  // Mark the output as rendering before snapshotting its revision. The status
  // write bumps updated_at, so taking the snapshot first made every client
  // render fail the stale-revision check in /renders/[id]/complete.
  await db
    .update(schema.contentOutputs)
    .set({ status: "rendering", updatedAt: new Date() })
    .where(eq(schema.contentOutputs.id, output.id));
  const [renderingOutput] = await db.select({ updatedAt: schema.contentOutputs.updatedAt }).from(schema.contentOutputs).where(eq(schema.contentOutputs.id, output.id)).limit(1);

  const renderId = `rnd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  // Ranking List: the format (4:5 or 9:16) is chosen per output in the page style.
  // Builder designs: the canvas of the output's own copy of the design (4:5, 1:1 or 9:16).
  const layerDoc = output.templateId === LAYERS_TEMPLATE_ID ? normalizeLayerDoc((output.config as Record<string, any>)?.layerDoc) : null;
  const dimensions = layerDoc && "doc" in layerDoc ? layerDocSize(layerDoc.doc)
    : imageDesignForTemplate(output.templateId || "") === "ranking-list" && slides[0]
    ? rankingCanvasSize(mergeSlideStyle(output.config as Record<string, any>, slides[0].styleOverrides as Record<string, any>))
    : templateRegistry.get(output.templateId || "")?.dimensions || (output.type === ContentType.VIDEO ? { width: 1080, height: 1920 } : { width: 1080, height: 1350 });
  const storage = getStorageProvider();
  const brand = await workspaceBrand(workspace.id);
  const manifest: ClientRenderManifest = {
    version: 1,
    renderId,
    outputId: output.id,
    contentId: output.contentId,
    type: output.type as "carousel" | "video",
    templateId: output.templateId,
    templateVersion: output.templateVersion,
    inputRevision,
    outputUpdatedAt: new Date(renderingOutput?.updatedAt ?? output.updatedAt).toISOString(),
    rendererVersion: "client-renderer-v1",
    width: dimensions.width,
    height: dimensions.height,
    frameRate: output.type === ContentType.VIDEO ? 30 : undefined,
    duration: output.type === ContentType.VIDEO ? Number(output.config?.mediaDuration || 5) : undefined,
    config: output.config || {},
    slides: slides.map((slide) => ({ id: slide.id, position: slide.position, templateSlideType: slide.templateSlideType, content: slide.content, styleOverrides: slide.styleOverrides })),
    sources: sourceAssets.map((asset) => ({ id: asset.id, type: asset.type, mimeType: asset.mimeType, url: storage.getUrl(asset.storageKey), width: asset.width, height: asset.height, duration: asset.duration })),
    // The output's workspace brand: its logo and footer files (served same-origin) and texts.
    logoUrl: brand.primaryLogoUrl,
    logoAltUrl: brand.secondaryLogoUrl,
    footerUrl: brand.socialFooterUrl,
    brand: { ...brand },
    limits: { maxArtifactBytes: output.type === ContentType.VIDEO ? 300 * 1024 * 1024 : 25 * 1024 * 1024, maxVideoDurationSeconds: 180 },
  };

  await db.insert(schema.renders).values({
    id: renderId,
    outputId: output.id,
    type: output.type,
    templateId: output.templateId,
    templateVersion: output.templateVersion || 1,
    input: manifest as unknown as Record<string, any>,
    status: "pending",
    executor: "client",
    inputRevision: idempotencyKey ? `${output.id}:${idempotencyKey}` : inputRevision,
    ownerId: (locals as any).user?.id || null,
    leaseExpiresAt: new Date(Date.now() + 15 * 60 * 1000),
  });
  return json({ mode: "client", message: "Client render ready", renderId, outputId: output.id, manifest });
};

/**
 * "Batalkan render": stops this output's server render (a video). A render waiting in the queue is
 * taken off it; one being encoded stops within a few seconds. `cancelled` says which it was
 * ("queued", "running", or "none" when nothing was rendering); the output is back to "ready".
 */
export const DELETE: RequestHandler = async ({ params, locals }) => {
  const { workspace } = requireWorkspace(locals);
  await outputInWorkspace(params.id, workspace.id);
  const [output] = await db.select({ id: schema.contentOutputs.id, type: schema.contentOutputs.type, contentId: schema.contentOutputs.contentId })
    .from(schema.contentOutputs).where(eq(schema.contentOutputs.id, params.id)).limit(1);
  if (!output) throw error(404, "Output not found");
  if (output.type !== ContentType.VIDEO) return json({ error: "Hanya render video yang bisa dibatalkan." }, { status: 400 });
  const cancelled = await cancelServerRender(output.id);
  if (cancelled !== "none") {
    const actor = actorOf(locals);
    await contentEngine.logAudit("output.render_cancelled", "content", output.contentId, actor.userId, { outputId: output.id, was: cancelled, ...actorDetails(actor) });
  }
  return json({ outputId: output.id, cancelled, status: "ready" });
};
