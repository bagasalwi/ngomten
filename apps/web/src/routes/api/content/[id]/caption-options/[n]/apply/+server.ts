import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { latestReadyGeneration } from "$lib/server/agent-api";
import { applyCaptionOption } from "$lib/server/caption-apply";

/** Uses option n (1, 2 or 3) of the newest caption job with options (the first caption's three included). */
export const POST: RequestHandler = async ({ params, locals, request }) => {
  const content = await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const row = await latestReadyGeneration(content.id);
  return applyCaptionOption({ content, row, n: params.n, locals, body: await request.json().catch(() => ({})) });
};
