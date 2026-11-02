import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { discardGeneration, loadGeneration, settledGeneration, timedGenerationView } from "$lib/server/caption-generations";

const NOT_FOUND = { error: "Pembuatan caption ini tidak ditemukan." };

/** The run's status for the editor's poll: stage, queue place and estimate while it runs, the options once ready. */
export const GET: RequestHandler = async ({ params, locals }) => {
  const { workspace } = requireWorkspace(locals);
  await contentInWorkspace(params.id, workspace.id);
  const row = await loadGeneration(params.id, params.generationId);
  if (!row) return json(NOT_FOUND, { status: 404 });
  return json({ generation: await timedGenerationView(await settledGeneration(row)) }, { headers: { "Cache-Control": "no-store" } });
};

/** "Buang pilihan": the options are not offered again (the version list is unchanged). */
export const DELETE: RequestHandler = async ({ params, locals, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  await contentInWorkspace(params.id, workspace.id);
  const row = await loadGeneration(params.id, params.generationId);
  if (!row) return json(NOT_FOUND, { status: 404 });
  await discardGeneration(row);
  return json({ ok: true });
};
