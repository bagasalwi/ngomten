import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentEngine } from "@mokusocial/content-engine";
import { JobType } from "@mokusocial/shared";
import { assetInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { queuedSlimAssetIds } from "$lib/server/heavy-videos";
import { isRenderedRole } from "$lib/asset-roles";

/** "Perkecil ke 720p": queue the worker's media.slim job for each source video (see heavy-videos.ts). */
export const POST: RequestHandler = async ({ request, locals }) => {
  const { workspace } = requireWorkspace(locals);
  const body = await request.json().catch(() => ({}));
  const raw: unknown[] = Array.isArray(body.assetIds) ? body.assetIds : [];
  const ids: string[] = [...new Set(raw.filter((id): id is string => typeof id === "string" && id.length < 128))].slice(0, 100);
  if (!ids.length) return json({ error: "Pilih video yang ingin diperkecil." }, { status: 400 });
  const assets = await Promise.all(ids.map((id) => assetInWorkspace(id, workspace.id)));
  if (assets.some((asset) => asset.type !== "video" || asset.renderId || isRenderedRole(asset.role))) return json({ error: "Hanya video sumber yang bisa diperkecil." }, { status: 400 });
  const queued = await queuedSlimAssetIds(ids);
  const fresh = ids.filter((id) => !queued.has(id));
  for (const id of fresh) await contentEngine.enqueueJob(JobType.MEDIA_SLIM, { assetId: id, workspaceId: workspace.id });
  return json({ queued: fresh.length }, { status: 202 });
};
