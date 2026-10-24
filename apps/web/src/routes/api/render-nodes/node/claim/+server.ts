import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { claimTask } from "@mokusocial/video-renderer/src/render-nodes";
import { requireNode } from "$lib/server/render-nodes";

/** POST — the oldest waiting encode, now this node's (204 when there is none). */
export const POST: RequestHandler = async ({ request }) => {
  const auth = await requireNode(request);
  if ("response" in auth) return auth.response;
  if (auth.node.paused) return new Response(null, { status: 204 });
  const task = await claimTask(auth.node.id);
  if (!task) return new Response(null, { status: 204 });
  // The node sees the command and the file names, never the server's paths.
  return json({ id: task.id, spec: task.spec });
};
