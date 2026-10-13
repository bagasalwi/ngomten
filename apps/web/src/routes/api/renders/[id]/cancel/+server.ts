import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { renderInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";

export const POST: RequestHandler = async ({ params, locals }) => {
  await renderInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const [attempt] = await db.select().from(schema.renders).where(eq(schema.renders.id, params.id)).limit(1);
  if (!attempt) throw error(404, "Render attempt not found");
  if (attempt.ownerId && attempt.ownerId !== (locals as any).user?.id) throw error(403, "Render attempt belongs to another session");
  if (!['completed', 'failed', 'cancelled', 'expired'].includes(attempt.status)) {
    await db.update(schema.renders).set({ status: "cancelled", terminalReason: "user_cancelled", completedAt: new Date(), leaseExpiresAt: null }).where(eq(schema.renders.id, attempt.id));
    await db.update(schema.contentOutputs).set({ status: "ready", updatedAt: new Date() }).where(eq(schema.contentOutputs.id, attempt.outputId));
  }
  return json({ renderId: attempt.id, status: "cancelled" });
};

