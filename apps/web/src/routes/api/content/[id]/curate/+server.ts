import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { contentEngine } from "@mokusocial/content-engine";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { actorDetails, actorOf } from "$lib/server/actor";

/**
 * Tandai final: headline, category, source and caption are final (curated_at / curated_by, 0045),
 * so pipelineStage moves to "curated". POST { curated: false } takes the mark away.
 */
export const POST: RequestHandler = async ({ params, locals, request }) => {
  const { workspace } = requireWorkspace(locals);
  const content = await contentInWorkspace(params.id, workspace.id);
  const body = await request.json().catch(() => ({}));
  if (body && typeof body === "object" && body.curated !== undefined && typeof body.curated !== "boolean") throw error(400, "curated harus true atau false.");
  const curated = body?.curated !== false;
  const actor = actorOf(locals);
  const now = new Date();
  await db.update(schema.contents)
    .set(curated ? { curatedAt: now, curatedBy: actor.userId } : { curatedAt: null, curatedBy: null })
    .where(eq(schema.contents.id, content.id));
  await contentEngine.logAudit(curated ? "content.curated" : "content.uncurated", "content", content.id, actor.userId, {
    before: { curatedAt: content.curatedAt, curatedBy: content.curatedBy },
    after: curated ? { curatedAt: now.toISOString(), curatedBy: actor.userId } : { curatedAt: null, curatedBy: null },
    ...actorDetails(actor),
  });
  return json({ curated, curatedAt: curated ? now : null, curatedBy: curated ? actor.userId : null });
};
