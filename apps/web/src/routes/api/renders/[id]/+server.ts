import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { renderInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { getStorageProvider } from "@mokusocial/storage";
import { and, eq, isNull } from "drizzle-orm";
import { receiveUpload, UploadSizeError } from "$lib/server/stream-upload";
import { invalidateAssetInventory } from "$lib/server/asset-inventory";

const MAX_REQUEST_BYTES = 320 * 1024 * 1024;

async function getAttempt(id: string, writable = true) {
  const [attempt] = await db.select().from(schema.renders).where(eq(schema.renders.id, id)).limit(1);
  if (!attempt) throw error(404, "Render attempt not found");
  if (writable && ["completed", "failed", "cancelled", "expired"].includes(attempt.status)) throw error(409, "Render attempt is no longer writable");
  return attempt;
}

export const GET: RequestHandler = async ({ params, locals }) => {
  await renderInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const attempt = await getAttempt(params.id, false);
  const artifacts = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.renderId, attempt.id));
  return json({ render: attempt, artifacts });
};

export const POST: RequestHandler = async ({ params, request, locals }) => {
  await renderInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const attempt = await getAttempt(params.id);
  const userId = (locals as any).user?.id;
  if (attempt.ownerId && attempt.ownerId !== userId) throw error(403, "Render attempt belongs to another session");

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_REQUEST_BYTES) throw error(413, "Render artifact is too large");
  const kind = request.headers.get("x-artifact-kind") === "video" ? "video" : "slide";
  const positionHeader = request.headers.get("x-artifact-position");
  const position = positionHeader ? Number(positionHeader) : null;
  if (kind === "slide" && (!Number.isInteger(position) || position! < 1)) throw error(400, "Slide position is required");
  const contentType = request.headers.get("content-type") || "";
  if (kind === "video" && !["video/mp4", "video/webm"].includes(contentType)) throw error(415, "Video artifacts must be MP4 or WebM");
  if (kind === "slide" && request.headers.get("content-type") !== "image/png") throw error(415, "Slide artifacts must be PNG");
  const manifest = attempt.input as Record<string, any>;
  if (kind === "slide" && position! > Number(manifest.slides?.length || 0)) throw error(400, "Unknown slide position");
  const configuredLimit = Number(manifest.limits?.maxArtifactBytes || MAX_REQUEST_BYTES);
  const limit = Number.isFinite(configuredLimit) && configuredLimit > 0 ? Math.min(MAX_REQUEST_BYTES, configuredLimit) : MAX_REQUEST_BYTES;
  const upload = await receiveUpload(request.body, limit).catch((cause) => {
    if (cause instanceof UploadSizeError) throw error(413, "Render artifact is empty or too large");
    throw cause;
  });
  try {
  const body = upload.signature;
  if (kind === "slide" && !(body[0] === 0x89 && body[1] === 0x50 && body[2] === 0x4e && body[3] === 0x47)) throw error(415, "Invalid PNG artifact");
  if (kind === "video" && contentType === "video/mp4" && !(upload.size > 12 && String.fromCharCode(...body.slice(4, 8)) === "ftyp")) throw error(415, "Invalid MP4 artifact");
  if (kind === "video" && contentType === "video/webm" && !(body[0] === 0x1a && body[1] === 0x45 && body[2] === 0xdf && body[3] === 0xa3)) throw error(415, "Invalid WebM artifact");

  const digest = upload.sha256;
  const storageKey = `renders/${attempt.outputId}/${attempt.id}/${kind === "video" ? `video.${contentType === "video/webm" ? "webm" : "mp4"}` : `slide-${String(position).padStart(3, "0")}.png`}`;
  const storage = getStorageProvider();
  await storage.putFile(storageKey, upload.filePath, kind === "video" ? contentType : "image/png");

  const [existing] = await db.select().from(schema.mediaAssets).where(and(
    eq(schema.mediaAssets.renderId, attempt.id),
    position === null ? isNull(schema.mediaAssets.position) : eq(schema.mediaAssets.position, position),
  )).limit(1);
  const values = {
    contentId: manifest.contentId,
    outputId: attempt.outputId,
    renderId: attempt.id,
    position,
    role: "render",
    type: kind === "video" ? "video" : "image",
    mimeType: kind === "video" ? contentType : "image/png",
    storageKey,
    originalFilename: kind === "video" ? `render.${contentType === "video/webm" ? "webm" : "mp4"}` : `slide-${String(position).padStart(2, "0")}.png`,
    width: Number(manifest.width) || null,
    height: Number(manifest.height) || null,
    duration: kind === "video" ? Number(manifest.duration || 0) : null,
    metadata: { sha256: digest, byteSize: upload.size, executor: "client", rendererVersion: manifest.rendererVersion },
  };
  if (existing) await db.update(schema.mediaAssets).set(values).where(eq(schema.mediaAssets.id, existing.id));
  else await db.insert(schema.mediaAssets).values({ id: `ast_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, ...values });
  invalidateAssetInventory();

  await db.update(schema.renders).set({ status: "uploading", progress: Math.min(99, Number(attempt.progress || 0)), leaseExpiresAt: new Date(Date.now() + 15 * 60 * 1000) }).where(eq(schema.renders.id, attempt.id));
  return json({ artifact: { kind, position, storageKey, sha256: digest } });
  } finally {
    await upload.cleanup();
  }
};
