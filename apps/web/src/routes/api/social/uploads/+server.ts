import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getStorageProvider } from "@mokusocial/storage";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { LIMITS, rateLimited } from "$lib/server/rate-limit";
import { receiveUpload, UploadSizeError } from "$lib/server/stream-upload";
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
