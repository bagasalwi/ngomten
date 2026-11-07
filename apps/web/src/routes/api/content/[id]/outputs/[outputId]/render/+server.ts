import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, eq } from "drizzle-orm";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { POST as renderOutput } from "../../../../../outputs/[id]/render/+server";

/**
 * Starts a render of this content's output: the same as POST /api/outputs/<id>/render (videos,
 * and images when IMAGE_RENDER_EXECUTOR=server, render in the worker). Poll
 * GET /api/content/<id>/outputs/<outputId> until status is "rendered" or "failed".
 */
export const POST: RequestHandler = async (event) => {
  const content = await contentInWorkspace(event.params.id, requireWorkspace(event.locals).workspace.id);
  const [output] = await db.select({ id: schema.contentOutputs.id }).from(schema.contentOutputs)
    .where(and(eq(schema.contentOutputs.id, event.params.outputId), eq(schema.contentOutputs.contentId, content.id))).limit(1);
  if (!output) throw error(404, "Output tidak ditemukan di konten ini.");
  return renderOutput({ ...event, params: { id: output.id } } as any);
};
