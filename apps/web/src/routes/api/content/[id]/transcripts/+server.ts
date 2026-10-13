import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { contentEngine } from "@mokusocial/content-engine";
import { JobType, type MediaTranscribePayload } from "@mokusocial/shared";
import { speechTranscriptId } from "@mokusocial/transcription";
import { and, asc, desc, eq } from "drizzle-orm";
import { publicTranscript } from "$lib/server/transcription";

/** A pending row younger than this is treated as a running job (avoids double-queuing on repeat clicks). */
const PENDING_FRESH_MS = 45 * 60_000;

/** GET ?kind=speech&assetId=… — transcripts of the content, newest first. */
export const GET: RequestHandler = async ({ params, url, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const kind = url.searchParams.get("kind") || "speech";
  const assetId = url.searchParams.get("assetId");
  const conditions = [eq(schema.transcripts.contentId, params.id), eq(schema.transcripts.kind, kind)];
  if (assetId) conditions.push(eq(schema.transcripts.assetId, assetId));
  const rows = await db.select().from(schema.transcripts).where(and(...conditions)).orderBy(desc(schema.transcripts.updatedAt)).limit(10);
  return json({ transcripts: rows.map(publicTranscript) });
};

/** POST { assetId?, language?, force? } — queue a media.transcribe job for the source video. */
export const POST: RequestHandler = async ({ params, request, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  if (!(locals as any).user?.id) throw error(401, "Unauthorized");
  const body = await request.json().catch(() => ({}));
  const language = typeof body.language === "string" ? body.language.trim().toLowerCase() : "";
  if (language && !/^[a-z]{2,3}$/.test(language)) throw error(400, "Kode bahasa tidak valid (contoh: id, en, ja).");

  const [content] = await db.select({ id: schema.contents.id }).from(schema.contents).where(eq(schema.contents.id, params.id)).limit(1);
  if (!content) throw error(404, "Konten tidak ditemukan.");

  let asset: typeof schema.mediaAssets.$inferSelect | undefined;
  if (typeof body.assetId === "string" && body.assetId) {
    [asset] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, body.assetId)).limit(1);
    if (!asset || asset.contentId !== params.id) throw error(404, "Media tidak ditemukan pada konten ini.");
  } else {
    const videos = await db
      .select()
      .from(schema.mediaAssets)
      .where(and(eq(schema.mediaAssets.contentId, params.id), eq(schema.mediaAssets.type, "video")))
      .orderBy(asc(schema.mediaAssets.position), asc(schema.mediaAssets.createdAt));
    asset = videos.find(row => row.role === "source") ?? videos.find(row => row.role !== "render");
  }
  if (!asset || asset.type !== "video") throw error(400, "Pilih video sebagai media utama untuk membuat subtitle.");

  const id = speechTranscriptId(params.id, asset.id);
  const [existing] = await db.select().from(schema.transcripts).where(eq(schema.transcripts.id, id)).limit(1);
  if (existing?.status === "pending" && Date.now() - new Date(existing.updatedAt).getTime() < PENDING_FRESH_MS) {
    return json({ queued: false, transcript: publicTranscript(existing) }, { status: 202 });
  }
  if (existing?.status === "ready" && !body.force && (!language || language === existing.language)) {
    return json({ queued: false, transcript: publicTranscript(existing) });
  }

  const now = new Date();
  const pending = { status: "pending", error: null, updatedAt: now };
  await db
    .insert(schema.transcripts)
    .values({ id, contentId: params.id, assetId: asset.id, kind: "speech", ...pending, createdAt: now })
    .onDuplicateKeyUpdate({ set: pending });
  const payload: MediaTranscribePayload = { contentId: params.id, assetId: asset.id, ...(language ? { language } : {}), force: true };
  const job = await contentEngine.enqueueJob(JobType.MEDIA_TRANSCRIBE, payload as unknown as Record<string, unknown>);
  const [row] = await db.select().from(schema.transcripts).where(eq(schema.transcripts.id, id)).limit(1);
  return json({ queued: true, jobId: job.id, transcript: publicTranscript(row ?? { id, assetId: asset.id, kind: "speech", status: "pending" }) }, { status: 202 });
};
