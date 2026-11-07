import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { loadGeneration } from "$lib/server/caption-generations";
import { applyCaptionOption } from "$lib/server/caption-apply";

/** Uses option n (1, 2 or 3) of this caption job as the content's caption (a new version). */
export const POST: RequestHandler = async ({ params, locals, request }) => {
  const content = await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const row = await loadGeneration(params.id, params.jobId);
  return applyCaptionOption({ content, row, n: params.n, locals, body: await request.json().catch(() => ({})) });
};
