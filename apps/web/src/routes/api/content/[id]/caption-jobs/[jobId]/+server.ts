import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { loadGeneration, settledGeneration, timedGenerationView } from "$lib/server/caption-generations";

/** A caption job: status (queued | running | ready | failed | chosen | discarded), stage, queue, options. */
export const GET: RequestHandler = async ({ params, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const row = await loadGeneration(params.id, params.jobId);
  if (!row) return json({ error: "NotFound", message: "Job caption tidak ditemukan." }, { status: 404 });
  return json({ job: await timedGenerationView(await settledGeneration(row)) }, { headers: { "Cache-Control": "no-store" } });
};
