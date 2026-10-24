import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { reportTaskProgress } from "@mokusocial/video-renderer/src/render-nodes";
import { requireHeldTask, requireNode } from "$lib/server/render-nodes";

/** POST { seconds } — the encode's position; renews the task's lease. */
export const POST: RequestHandler = async ({ request, params }) => {
  const auth = await requireNode(request);
  if ("response" in auth) return auth.response;
  const held = await requireHeldTask(params.id, auth.node.id);
  if ("response" in held) return held.response;
  const body = await request.json().catch(() => ({}));
  const seconds = Math.max(0, Number(body.seconds) || 0);
  return json({ progress: await reportTaskProgress(held.task, seconds) });
};
