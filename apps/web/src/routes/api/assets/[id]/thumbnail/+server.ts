import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { assetInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { getThumbnail } from "$lib/server/thumbnail";

/** A small JPEG of an image or video asset for content lists (generated once, then cached). */
export const GET: RequestHandler = async ({ locals, params }) => {
  const asset = await assetInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  if (asset.type !== "image" && asset.type !== "video") throw error(404, "Thumbnail tidak tersedia.");
  let body: Buffer;
  try {
    body = await getThumbnail(asset);
  } catch {
    throw error(404, "Thumbnail tidak tersedia.");
  }
  // Assets never change under the same id (a new render or cover is a new asset).
  return new Response(new Uint8Array(body), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=604800, immutable" } });
};
