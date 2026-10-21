import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { appendChunk, ChunkedUploadError, discardChunkedUpload } from "$lib/server/chunked-uploads";

/** One piece of a large upload (raw body) at X-Upload-Offset; answers how much has arrived. */
export const PUT: RequestHandler = async ({ locals, request, url, params }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const offset = Number(request.headers.get("x-upload-offset"));
  if (!Number.isSafeInteger(offset) || offset < 0) return json({ error: "Posisi potongan tidak valid." }, { status: 400 });
  try {
    const upload = await appendChunk(params.id, { userId: user.id, workspaceId: workspace.id }, offset, request.body);
    return json({ received: upload.received, size: upload.size });
  } catch (error) {
    if (error instanceof ChunkedUploadError) return json({ error: error.message, received: error.received }, { status: error.status });
    throw error;
  }
};

/** Cancel a large upload. */
export const DELETE: RequestHandler = async ({ locals, request, url, params }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  await discardChunkedUpload(params.id, { userId: user.id, workspaceId: workspace.id });
  return json({ success: true });
};
