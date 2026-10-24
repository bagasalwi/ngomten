import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { failTask } from "@mokusocial/video-renderer/src/render-nodes";
import { requireNode } from "$lib/server/render-nodes";

/** POST { error } — the node could not encode it; the server does. */
export const POST: RequestHandler = async ({ request, params }) => {
  const auth = await requireNode(request);
  if ("response" in auth) return auth.response;
  const body = await request.json().catch(() => ({}));
  await failTask(params.id, auth.node.id, typeof body.error === "string" ? body.error : "");
  return json({ ok: true });
};
