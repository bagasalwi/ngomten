import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { renderInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { and, asc, eq } from "drizzle-orm";

export const POST: RequestHandler = async ({ params, locals }) => {
  await renderInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const [attempt] = await db.select().from(schema.renders).where(eq(schema.renders.id, params.id)).limit(1);
  if (!attempt) throw error(404, "Render attempt not found");
  if (attempt.ownerId && attempt.ownerId !== (locals as any).user?.id) throw error(403, "Render attempt belongs to another session");
  if (attempt.status === "completed") return json({ renderId: attempt.id, status: "completed" });
  if (["failed", "cancelled", "expired"].includes(attempt.status)) throw error(409, "Render attempt is no longer completable");

  const manifest = attempt.input as Record<string, any>;
  const artifacts = await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.renderId, attempt.id)).orderBy(asc(schema.mediaAssets.position));
  const expected = attempt.type === "carousel" ? Number(manifest.slides?.length || 0) : 1;
  if (artifacts.length !== expected) throw error(400, `Expected ${expected} artifacts, received ${artifacts.length}`);
  if (attempt.type === "carousel" && artifacts.some((asset, index) => asset.position !== index + 1 || asset.mimeType !== "image/png")) throw error(400, "Carousel artifacts are incomplete or out of order");
  if (attempt.type === "video" && (artifacts.length !== 1 || !artifacts[0].mimeType.startsWith("video/"))) throw error(400, "Video artifact is missing");

  const [output] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, attempt.outputId)).limit(1);
  if (!output) throw error(404, "Output not found");
  if (manifest.outputUpdatedAt && new Date(output.updatedAt).toISOString() !== manifest.outputUpdatedAt) {
    await db.update(schema.renders).set({ status: "failed", terminalReason: "stale_revision", error: "Output changed while rendering" }).where(eq(schema.renders.id, attempt.id));
    // Release the output so the editor offers a fresh render instead of a stuck "rendering" state.
    await db.update(schema.contentOutputs).set({ status: "ready", updatedAt: new Date() }).where(and(eq(schema.contentOutputs.id, attempt.outputId), eq(schema.contentOutputs.status, "rendering")));
    throw error(409, "Output changed while rendering; start a new render");
  }

  await db.transaction(async (tx) => {
    const [lockedAttempt] = await tx.select({ status: schema.renders.status }).from(schema.renders).where(eq(schema.renders.id, attempt.id)).limit(1);
    if (lockedAttempt?.status === "completed") return;
    await tx.update(schema.renders).set({ status: "completed", progress: 100, completedAt: new Date(), leaseExpiresAt: null }).where(eq(schema.renders.id, attempt.id));
    await tx.update(schema.contentOutputs).set({ status: "rendered", activeRenderId: attempt.id, updatedAt: new Date() }).where(and(eq(schema.contentOutputs.id, attempt.outputId), eq(schema.contentOutputs.status, "rendering")));
  });
  return json({ renderId: attempt.id, outputId: attempt.outputId, status: "completed", artifacts });
};
