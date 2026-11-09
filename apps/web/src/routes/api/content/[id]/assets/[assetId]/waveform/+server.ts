import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@mokusocial/database";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { getWaveform } from "$lib/server/waveform";

/**
 * GET — the audio peaks of one of the content's videos for the editor's timeline
 * (`{ version, step, duration, peaks[] }`, 0–1 per 50 ms; empty for a silent video). Computed
 * once and cached in storage. Any member of the workspace.
 */
export const GET: RequestHandler = async ({ params, locals, setHeaders }) => {
  const { workspace } = requireWorkspace(locals);
  await contentInWorkspace(params.id, workspace.id, { deleted: "include" });
  const [asset] = await db.select({ id: schema.mediaAssets.id, contentId: schema.mediaAssets.contentId, storageKey: schema.mediaAssets.storageKey, type: schema.mediaAssets.type })
    .from(schema.mediaAssets).where(and(eq(schema.mediaAssets.id, params.assetId), eq(schema.mediaAssets.contentId, params.id))).limit(1);
  if (!asset) throw error(404, "Media tidak ditemukan.");
  if (asset.type !== "video") throw error(400, "Gelombang suara hanya untuk video.");
  try {
    const waveform = await getWaveform(asset);
    setHeaders({ "Cache-Control": "private, max-age=86400" });
    return json(waveform);
  } catch (cause) {
    console.warn(`[waveform] ${asset.id}:`, cause);
    throw error(500, "Gelombang suara tidak dapat dibaca dari video ini.");
  }
};
