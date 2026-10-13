import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { contentEngine } from "@mokusocial/content-engine";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";

export const POST: RequestHandler = async ({ params, request, locals }) => {
  await outputInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const body = await request.json();
  if (!Array.isArray(body.slideIds)) {
    throw error(400, "slideIds must be an array");
  }

  await contentEngine.reorderSlides(params.id, body.slideIds);
  await db.update(schema.contentOutputs).set({ status: "ready", updatedAt: new Date() }).where(eq(schema.contentOutputs.id, params.id));
  return json({ success: true });
};
