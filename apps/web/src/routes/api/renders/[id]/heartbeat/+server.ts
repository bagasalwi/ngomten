import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { renderInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";

export const POST: RequestHandler = async ({ params, request, locals }) => {
  await renderInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const [attempt] = await db.select().from(schema.renders).where(eq(schema.renders.id, params.id)).limit(1);
  if (!attempt) throw error(404, "Render attempt not found");
  if (attempt.ownerId && attempt.ownerId !== (locals as any).user?.id) throw error(403, "Render attempt belongs to another session");
  if (["completed", "failed", "cancelled", "expired"].includes(attempt.status)) return json({ status: attempt.status });
  const body = await request.json().catch(() => ({}));
  const progress = Number.isFinite(Number(body.progress)) ? Math.max(0, Math.min(99, Math.round(Number(body.progress)))) : attempt.progress;
  await db.update(schema.renders).set({ status: attempt.status === "pending" ? "rendering" : attempt.status, progress, leaseExpiresAt: new Date(Date.now() + 15 * 60 * 1000) }).where(eq(schema.renders.id, attempt.id));
  return json({ status: "rendering", progress });
};

