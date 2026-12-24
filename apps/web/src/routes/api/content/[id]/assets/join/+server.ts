import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { randomUUID } from "node:crypto";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isRenderedRole } from "$lib/asset-roles";
import { db, schema } from "@ngomten/database";
import { contentEngine } from "@ngomten/content-engine";
import { JobType } from "@ngomten/shared";
import { JOIN_ITEMS_MAX, JOIN_TRANSITIONS, JOIN_VIDEOS_MAX_SECONDS, joinedLength, joinListProblem, joinPhotoSeconds, photoPartProblem, resolvePhotoPart, type PhotoPart } from "@ngomten/shared/src/join-videos";
import { eq } from "drizzle-orm";

/**
 * "Gabung video & foto": POST { assetIds, photoSeconds?, parts?, transition? } — the content's own
 * videos and photos, in play order, become one new source video (the worker's media.join job); each
 * photo is shown photoSeconds (1–10, default 3) unless its part says otherwise. `parts` (tahap 3) has
 * one entry per position: a photo's seconds, motion, fit and focus, or null. `transition` is "cut"
 * or "fade". One photo alone may become a video; videos alone need two.
 * GET ?jobId= — the job's state and, once done, the asset.
 */
export const POST: RequestHandler = async ({ params, request, locals }) => {
  const { workspace } = requireWorkspace(locals);
  await contentInWorkspace(params.id, workspace.id);
  const user = (locals as any).user;
  if (!user?.id) throw error(401, "Unauthorized");
  const body = await request.json().catch(() => ({}));
  const ids: unknown[] = Array.isArray(body.assetIds) ? body.assetIds : [];
  if (!ids.length || ids.length > JOIN_ITEMS_MAX || !ids.every((id) => typeof id === "string" && id.length < 129)) return json({ error: ids.length > JOIN_ITEMS_MAX ? `Maksimal ${JOIN_ITEMS_MAX} video dan foto.` : "Pilih video atau foto." }, { status: 400 });
  const photoSeconds = joinPhotoSeconds(body.photoSeconds);
  if (photoSeconds === null) return json({ error: "Lama tiap foto tidak valid." }, { status: 400 });
  const parts: Array<PhotoPart | null> | undefined = body.parts;
  if (parts !== undefined && (!Array.isArray(parts) || parts.length !== ids.length)) return json({ error: "Pengaturan foto tidak cocok dengan urutannya." }, { status: 400 });
  const partProblem = (parts || []).map(photoPartProblem).find(Boolean);
  if (partProblem) return json({ error: partProblem }, { status: 400 });
  const transition = body.transition ?? "cut";
  if (!JOIN_TRANSITIONS.some((item) => item.value === transition)) return json({ error: "Transisi tidak valid." }, { status: 400 });
  const own = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, params.id));
  // The content's own videos and photos: no render, its cover or a video's frame.
  const assets = ids.map((id) => own.find((asset) => asset.id === id && asset.contentId === params.id && !isRenderedRole(asset.role) && asset.role !== "frame" && (asset.type === "video" || asset.type === "image")));
  if (assets.some((asset) => !asset)) return json({ error: "Hanya video dan foto sumber dari konten ini yang bisa digabung." }, { status: 400 });
  const problem = joinListProblem(assets.map((asset) => (asset!.type === "image" ? "image" : "video")));
  if (problem) return json({ error: problem }, { status: 400 });
  const lengths = assets.map((asset, i) => (asset!.type === "image" ? resolvePhotoPart(parts?.[i], photoSeconds).seconds : asset!.duration || 0));
  if (joinedLength(lengths, transition) > JOIN_VIDEOS_MAX_SECONDS) return json({ error: `Total maksimal ${JOIN_VIDEOS_MAX_SECONDS / 60} menit.` }, { status: 400 });
  const joinedId = `ast_join_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
  // One try: a file that cannot be read will not be readable the second time, and somebody is waiting for the answer.
  const job = await contentEngine.enqueueJob(JobType.MEDIA_JOIN, { contentId: params.id, workspaceId: workspace.id, assetIds: ids, joinedId, userId: user.id, photoSeconds, ...(parts ? { parts } : {}), transition }, new Date(), { maxAttempt: 1 });
  return json({ status: "pending", jobId: job.id }, { status: 202 });
};

export const GET: RequestHandler = async ({ params, url, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const jobId = url.searchParams.get("jobId") || "";
  const [job] = jobId ? await db.select().from(schema.jobs).where(eq(schema.jobs.id, jobId)).limit(1) : [];
  const payload = (job?.payload || {}) as { contentId?: string; joinedId?: string };
  if (!job || job.type !== JobType.MEDIA_JOIN || payload.contentId !== params.id || !payload.joinedId) throw error(404, "Gabungan video tidak ditemukan.");
  const assets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, payload.joinedId)).limit(1);
  const asset = assets.find((row) => row.id === payload.joinedId);
  if (asset) return json({ status: "completed", asset });
  if (job.status === "failed" || job.status === "completed") return json({ status: "failed", error: job.error || "Video belum bisa digabung. Coba lagi." });
  return json({ status: "pending" });
};
