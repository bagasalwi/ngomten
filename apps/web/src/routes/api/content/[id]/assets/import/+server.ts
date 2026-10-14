import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { createHash } from "node:crypto";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { contentEngine } from "@mokusocial/content-engine";
import { JobType, parseVideoLink, type MediaImportPayload } from "@mokusocial/shared";
import { eq } from "drizzle-orm";

/** Same id as the worker's linkedMediaAssetId (apps/worker/src/media-import.ts). */
const linkedAssetId = (contentId: string, url: string) => `ast_link_${contentId}_${createHash("sha256").update(url.trim()).digest("hex").slice(0, 16)}`.slice(0, 128);

/**
 * POST { url } — imports a second video link into the content (Reels Compare's media B) through
 * the yt-dlp import job (`media.import`). GET ?jobId= — the job's state and, once done, the asset.
 */
export const POST: RequestHandler = async ({ params, request, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const user = (locals as any).user;
  if (!user?.id) throw error(401, "Unauthorized");
  const body = await request.json().catch(() => ({}));
  const link = parseVideoLink(typeof body.url === "string" ? body.url : "");
  if (!link || link.platform === "x") return json({ error: "Link video belum didukung. Tempel link YouTube, TikTok, atau Facebook ke satu video." }, { status: 400 });
  const url = link.url;
  const assetId = linkedAssetId(params.id, url);
  const [existing] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, assetId)).limit(1);
  if (existing) return json({ status: "completed", asset: existing });
  const payload: MediaImportPayload = { contentId: params.id, url, requestedBy: user.id };
  const job = await contentEngine.enqueueJob(JobType.MEDIA_IMPORT, payload as unknown as Record<string, unknown>);
  return json({ status: "pending", jobId: job.id }, { status: 202 });
};

export const GET: RequestHandler = async ({ params, url, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const jobId = url.searchParams.get("jobId") || "";
  const [job] = jobId ? await db.select().from(schema.jobs).where(eq(schema.jobs.id, jobId)).limit(1) : [];
  const payload = (job?.payload || {}) as Partial<MediaImportPayload>;
  if (!job || job.type !== JobType.MEDIA_IMPORT || payload.contentId !== params.id || typeof payload.url !== "string") throw error(404, "Impor tidak ditemukan.");
  const [asset] = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, linkedAssetId(params.id, payload.url))).limit(1);
  if (asset) return json({ status: "completed", asset });
  if (job.status === "failed") return json({ status: "failed", error: job.error || "Video tidak dapat diunduh dari link ini." });
  return json({ status: job.status === "completed" ? "failed" : "pending", ...(job.status === "completed" ? { error: "Video tidak ditemukan setelah impor. Coba lagi." } : {}) });
};
