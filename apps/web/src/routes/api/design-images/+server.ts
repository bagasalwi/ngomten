import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { designImageFromLibrary, designImageFromUpload } from "$lib/server/design-images";

/**
 * POST multipart { file } or JSON { libraryAssetId } — Gambar tetap for a builder design: a new
 * upload (PNG, JPG or WebP up to 20 MB; it joins Pustaka too) or a picture already in Pustaka.
 * Answers { image: { src, url, name } }; `src` is what the layer stores.
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  if ((request.headers.get("content-type") || "").includes("application/json")) {
    const body = await request.json().catch(() => null);
    return json({ image: await designImageFromLibrary(workspace.id, String(body?.libraryAssetId || "")) });
  }
  const form = await request.formData();
  const file = form.get("file");
  return json({ image: await designImageFromUpload(workspace.id, user.id, file instanceof File ? file : null) }, { status: 201 });
};
