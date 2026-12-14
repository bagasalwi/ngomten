import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@ngomten/database";
import { eq } from "drizzle-orm";
import { selectPrimaryVideo, workspaceBrand } from "@ngomten/content-engine";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { playableVideoSrc } from "$lib/playable-video";
import { dragRules, fieldsFor, supports } from "$lib/app-preview/kit";
import { previewKit } from "$lib/server/app-preview-kit";

/**
 * GET — what the Android app's native editor needs for one output: the output (template, config,
 * updatedAt for the save's conflict check), whether the native editor draws its template, the
 * workspace brand, the content's media, the Reels Card insert images, the panels' fields, the drag
 * rules, and the preview kit to load.
 */
export const GET: RequestHandler = async ({ params, locals }) => {
  const { workspace } = requireWorkspace(locals);
  await outputInWorkspace(params.outputId, workspace.id);
  const [output] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, params.outputId)).limit(1);
  if (!output) return json({ error: "NotFound", message: "Desain tidak ditemukan." }, { status: 404 });
  const assets = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.contentId, output.contentId));
  const sources = assets.filter((asset) => asset.role !== "render" && !asset.outputId);
  const video = selectPrimaryVideo(sources);
  const picture = video ? null : sources.find((asset) => asset.type === "image");
  const config = (output.config && typeof output.config === "object" ? output.config : {}) as Record<string, any>;
  const kit = await previewKit();
  return json({
    output: { id: output.id, contentId: output.contentId, name: output.name, type: output.type, status: output.status, templateId: output.templateId, config, updatedAt: output.updatedAt },
    supported: supports(output.templateId || "", config),
    // The panels' controls and what a drag on each part changes (kit.ts).
    fields: fieldsFor(output.templateId || "", config),
    drag: dragRules(output.templateId || "", config),
    brand: await workspaceBrand(workspace.id),
    // assetId: the timeline's audio wave (GET /api/content/:id/assets/:assetId/waveform); duration in seconds when known.
    media: video ? { url: playableVideoSrc(video), type: "video", assetId: video.id, duration: video.duration ?? null } : picture ? { url: `/api/storage/${picture.storageKey}`, type: "image" } : null,
    insertImages: Object.fromEntries(sources.filter((asset) => asset.type === "image" && asset.storageKey).map((asset) => [asset.id, `/api/storage/${asset.storageKey}`])),
    kit: { version: kit.version, url: `/api/app/preview-kit.js?v=${kit.version}` },
  }, { headers: { "Cache-Control": "no-store" } });
};
