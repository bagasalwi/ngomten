import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { appendChunk, ChunkedUploadError, chunkedUploadStatus, completeChunkedUpload, discardChunkedUpload, getChunkedUpload } from "$lib/server/chunked-uploads";

const failed = (error: unknown) => {
  if (error instanceof ChunkedUploadError) return json({ error: error.message, received: error.received }, { status: error.status, headers: { "Cache-Control": "no-store" } });
  throw error;
};

/** How much has arrived ({ received, size, complete, lastPart }): a dropped upload resumes from there. */
export const GET: RequestHandler = async ({ locals, params }) => {
  const { workspace, user } = requireWorkspace(locals);
  try {
    return json(chunkedUploadStatus(await getChunkedUpload(params.id, { userId: user.id, workspaceId: workspace.id })), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failed(error);
  }
};

/** One piece (raw body) at X-Upload-Offset, checked against X-Upload-Sha256 when sent; answers how much has arrived. */
export const PUT: RequestHandler = async ({ locals, request, url, params }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const offset = Number(request.headers.get("x-upload-offset"));
  if (!Number.isSafeInteger(offset) || offset < 0) return json({ error: "Posisi potongan tidak valid." }, { status: 400 });
  const sha256 = request.headers.get("x-upload-sha256");
  try {
    const upload = await appendChunk(params.id, { userId: user.id, workspaceId: workspace.id }, offset, request.body, sha256 && /^[a-f0-9]{64}$/i.test(sha256) ? sha256 : null);
    return json({ received: upload.received, size: upload.size });
  } catch (error) {
    return failed(error);
  }
};

/** Complete: every byte arrived, the size and sha256 match. Then the upload can be used by id. */
export const POST: RequestHandler = async ({ locals, request, url, params }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  try {
    return json(chunkedUploadStatus(await completeChunkedUpload(params.id, { userId: user.id, workspaceId: workspace.id })));
  } catch (error) {
    return failed(error);
  }
};

/** Cancel an upload. */
export const DELETE: RequestHandler = async ({ locals, request, url, params }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  await discardChunkedUpload(params.id, { userId: user.id, workspaceId: workspace.id });
  return json({ success: true });
};
