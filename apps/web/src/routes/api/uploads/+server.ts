import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { LIMITS, rateLimited } from "$lib/server/rate-limit";
import { ChunkedUploadError, chunkedUploadStatus, createChunkedUpload } from "$lib/server/chunked-uploads";

/**
 * Start an upload in pieces { name, type, size, sha256? }: answers its id and the largest piece
 * for PUT /api/uploads/[id] (lib/upload sends 1–8 MB pieces and resumes after a drop).
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  if (rateLimited(`chunked-upload:${user.id}`, LIMITS.chunkedUpload)) return json({ error: "Terlalu banyak unggahan. Coba lagi nanti." }, { status: 429 });
  const body = await request.json().catch(() => null);
  try {
    const upload = await createChunkedUpload({ userId: user.id, workspaceId: workspace.id }, { name: String(body?.name || ""), type: String(body?.type || ""), size: Number(body?.size), sha256: typeof body?.sha256 === "string" ? body.sha256 : undefined });
    return json(chunkedUploadStatus(upload), { status: 201 });
  } catch (error) {
    if (error instanceof ChunkedUploadError) return json({ error: error.message }, { status: error.status });
    throw error;
  }
};
