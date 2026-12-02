import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { getThumbnail } from "$lib/server/thumbnail";
import { libraryAssetIn, libraryThumbnailKey, libraryThumbnailSource } from "$lib/server/asset-library";

/** A small JPEG of a Pustaka image or video (generated once, then cached beside the library). */
export const GET: RequestHandler = async ({ locals, params }) => {
  const asset = await libraryAssetIn(requireWorkspace(locals).workspace.id, params.id);
  let body: Buffer;
  try {
    body = await getThumbnail(libraryThumbnailSource(asset), undefined, libraryThumbnailKey(asset));
  } catch {
    throw error(404, "Thumbnail tidak tersedia.");
  }
  return new Response(new Uint8Array(body), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=604800, immutable" } });
};
