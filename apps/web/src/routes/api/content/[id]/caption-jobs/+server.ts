import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { desc, eq } from "drizzle-orm";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { aiAssistLimited } from "$lib/server/rate-limit";
import { generationView, startCaptionGeneration } from "$lib/server/caption-generations";

/**
 * Caption jobs ("Buat 3 pilihan" for agents): POST { context?, trigger?, style?: { tones, length,
 * notes } } queues one run (202, or the run already open). Poll GET …/caption-jobs/<jobId> until
 * status is "ready", then POST …/caption-jobs/<jobId>/options/<n>/apply (n from 1).
 * GET lists this content's recent runs.
 */
export const POST: RequestHandler = async ({ params, locals, request }) => {
  const { user, workspace } = requireWorkspace(locals);
  await contentInWorkspace(params.id, workspace.id);
  const body = await request.json().catch(() => ({}));
  const limited = aiAssistLimited("caption-variants", locals.apiToken ? `token:${locals.apiToken.id}` : user.id);
  if (limited) return json({ error: "RateLimited", message: limited }, { status: 429 });
  const { generation, created } = await startCaptionGeneration({ contentId: params.id, workspaceId: workspace.id, userId: user.id, body });
  return json({ job: generation, created }, { status: 202 });
};

export const GET: RequestHandler = async ({ params, locals }) => {
  await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const rows = await db.select().from(schema.captionGenerations).where(eq(schema.captionGenerations.contentId, params.id)).orderBy(desc(schema.captionGenerations.createdAt)).limit(10);
  return json({ jobs: rows.map(generationView) });
};
