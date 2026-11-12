import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { actorDetails, actorOf } from "$lib/server/actor";
import { db, schema } from "@mokusocial/database";
import { contentEngine, duplicateOutput } from "@mokusocial/content-engine";
import { otherRatio } from "@mokusocial/template-engine";
import { asc, eq } from "drizzle-orm";

/**
 * POST { ratio? } — "Duplikat output": a copy of this output in the same content, with its design,
 * texts and pages, not rendered yet. `ratio` ("9:16" | "4:5") copies it into the design's other
 * frame, for the designs that are rendered in two (Kutipan + Gambar as a Reel, Ranking List).
 */
export const POST: RequestHandler = async ({ params, locals, request }) => {
  const { workspace } = requireWorkspace(locals);
  await outputInWorkspace(params.id, workspace.id);
  const body = await request.json().catch(() => ({}));
  const [source] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, params.id)).limit(1);
  if (!source) throw error(404, "Output not found");
  const ratio = body?.ratio;
  if (ratio !== undefined) {
    const [first] = await db.select({ styleOverrides: schema.carouselSlides.styleOverrides }).from(schema.carouselSlides)
      .where(eq(schema.carouselSlides.outputId, source.id)).orderBy(asc(schema.carouselSlides.position)).limit(1);
    const other = otherRatio(source, first?.styleOverrides);
    if (!other) return json({ error: "Desain ini hanya punya satu ukuran." }, { status: 400 });
    if (ratio !== other) return json({ error: `Output ini bisa disalin ke ${other}.` }, { status: 400 });
  }
  const output = await duplicateOutput(source.id, { ratio });
  const actor = actorOf(locals);
  await contentEngine.logAudit("output.duplicated", "content", source.contentId, actor.userId, { from: source.id, outputId: output.id, ...(ratio ? { ratio } : {}), ...actorDetails(actor) });
  return json({ output }, { status: 201 });
};
