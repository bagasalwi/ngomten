import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getStorageProvider } from "@mokusocial/storage";
import path from "node:path";
import { requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { ChunkedUploadError, finishChunkedUploads } from "$lib/server/chunked-uploads";

const allowedTypes = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];

/** Stores one branding image under branding/<workspaceId>/ and answers where it lives. */
async function storeBrandingImage(workspaceId: string, file: File | null, categoryValue: unknown) {
  // The category becomes part of the file name: keep it to a short slug so it can never leave branding/.
  const category = String(categoryValue || "logo").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 32) || "logo";

  if (!file) {
    throw error(400, "File gambar diperlukan");
  }

  if (!allowedTypes.includes(file.type)) {
    throw error(400, "Format file harus PNG, JPG, WebP, atau SVG");
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const cleanName = path.basename(file.name).replace(/[^a-zA-Z0-9._-]/g, "_");
  const ext = path.extname(cleanName) || ".png";
  const filename = `${category}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${ext}`;
  // Workspace ids are [a-z0-9_]; anything else would never reach here, but keep the path a single segment.
  const folder = workspaceId.replace(/[^a-zA-Z0-9_-]/g, "_");
  const storageKey = `branding/${folder}/${filename}`;

  const storage = getStorageProvider();
  await storage.put(storageKey, buffer, file.type);

  const url = storage.getUrl(storageKey);

  return {
    success: true,
    url,
    storageKey,
    filename,
    contentType: file.type,
  };
}

/**
 * Branding images (brand logos and footer, an output's own logo or footer, a highlight partner
 * logo). Any member may upload (editors set per-output logos); files are stored per workspace
 * under branding/<workspaceId>/. Files uploaded before workspaces stay under branding/.
 * Multipart { file, category }, or JSON { uploadId, category } for a file sent in pieces first
 * (POST/PUT /api/uploads); both run the same checks.
 */
export const POST: RequestHandler = async ({ request, locals, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if ((request.headers.get("content-type") || "").includes("application/json")) {
    if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
    const body = await request.json().catch(() => null);
    try {
      return json(await finishChunkedUploads([String(body?.uploadId || "")], { userId: user.id, workspaceId: workspace.id }, `branding:${String(body?.category || "")}`,
        ([upload]) => storeBrandingImage(workspace.id, upload.file, body?.category)));
    } catch (failure) {
      if (failure instanceof ChunkedUploadError) throw error(failure.status === 422 ? 422 : 400, failure.status === 422 ? failure.message : "Unggahan file tidak lengkap. Pilih file lagi.");
      throw failure;
    }
  }
  const formData = await request.formData();
  const file = formData.get("file");
  return json(await storeBrandingImage(workspace.id, file instanceof File ? file : null, formData.get("category")));
};
