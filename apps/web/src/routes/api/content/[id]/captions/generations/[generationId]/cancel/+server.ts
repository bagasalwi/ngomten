import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { cancelGeneration, generationView, loadGeneration } from "$lib/server/caption-generations";

/**
 * POST — "Batal" on a run still waiting or writing. 409 when it already ended (the poll shows how).
 * Answers with the run as it is now (discarded, its inputs kept for the form).
 */
export const POST: RequestHandler = async ({ params, locals, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  await contentInWorkspace(params.id, workspace.id);
  const row = await loadGeneration(params.id, params.generationId);
  if (!row) return json({ error: "Pembuatan caption ini tidak ditemukan." }, { status: 404 });
  if (!(await cancelGeneration(row))) return json({ error: "Pembuatan caption ini sudah selesai." }, { status: 409 });
  const now = await loadGeneration(params.id, params.generationId);
  return json({ generation: generationView(now ?? row) });
};
