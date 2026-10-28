import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getStorageProvider } from "@mokusocial/storage";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { LIMITS, rateLimited } from "$lib/server/rate-limit";
import { receiveUpload, UploadSizeError } from "$lib/server/stream-upload";
import { ChunkedUploadError, finishChunkedUploads } from "$lib/server/chunked-uploads";
import { open } from "node:fs/promises";
import { EXTENSION, measure, sniffMime } from "$lib/server/social-posts";

const maxBytes = () => Math.max(1, Number(process.env.SOCIAL_UPLOAD_MAX_MB) || 500) * 1024 * 1024;

/**
 * One media file for a social post (raw body). The type comes from the file's first bytes; it is
 * stored under social/<workspace>/ (outside the web root: /api/storage serves only known keys,
 * and these are removed after the post is published).
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  if (rateLimited(`social-upload:${user.id}`, LIMITS.socialUpload)) return json({ error: "Terlalu banyak unggahan. Coba lagi nanti." }, { status: 429 });
  // A file sent in pieces first (POST/PUT /api/uploads) arrives as { uploadId }; a repeat of the
  // same request (its answer was lost) gets the same upload.
  if ((request.headers.get("content-type") || "").includes("application/json")) {
    const owner = { userId: user.id, workspaceId: workspace.id };
    const id = String((await request.json().catch(() => null))?.uploadId || "");
    try {
      const result = await finishChunkedUploads([id], owner, "social-upload", async ([{ meta, path }]) => {
        if (meta.size > maxBytes()) return { status: 413, body: { error: `File terlalu besar (maksimal ${Math.round(maxBytes() / 1024 / 1024)} MB).` } };
        const handle = await open(path, "r");
        const signature = Buffer.alloc(16);
        try { await handle.read(signature, 0, 16, 0); } finally { await handle.close(); }
        const mimeType = sniffMime(signature);
        if (!mimeType) return { status: 415, body: { error: "Format file tidak didukung. Pakai JPG, PNG, WebP, MP4, MOV, atau WebM." } };
        const storageKey = `social/${workspace.id}/up_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${EXTENSION[mimeType]}`;
        await getStorageProvider().putFile(storageKey, path, mimeType);
        return { status: 201, body: { upload: await measure(storageKey, mimeType) } };
      });
      return json(result.body, { status: result.status });
    } catch (error) {
      if (error instanceof ChunkedUploadError) return json({ error: error.status === 422 ? error.message : "Unggahan file tidak lengkap. Pilih file lagi." }, { status: error.status === 422 ? 422 : 400 });
      throw error;
    }
  }
  let upload;
  try {
    upload = await receiveUpload(request.body, maxBytes());
  } catch (error) {
    if (error instanceof UploadSizeError) return json({ error: `File terlalu besar atau kosong (maksimal ${Math.round(maxBytes() / 1024 / 1024)} MB).` }, { status: 413 });
    throw error;
  }
  try {
    const mimeType = sniffMime(upload.signature);
    if (!mimeType) return json({ error: "Format file tidak didukung. Pakai JPG, PNG, WebP, MP4, MOV, atau WebM." }, { status: 415 });
    const storageKey = `social/${workspace.id}/up_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${EXTENSION[mimeType]}`;
    await getStorageProvider().putFile(storageKey, upload.filePath, mimeType);
    return json({ upload: await measure(storageKey, mimeType) }, { status: 201 });
  } finally {
    await upload.cleanup();
  }
};
