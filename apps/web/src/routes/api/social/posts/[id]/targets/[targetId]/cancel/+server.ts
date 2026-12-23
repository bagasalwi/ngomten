import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@ngomten/database";
import { and, eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { giveUpTargets, targetInWorkspace } from "$lib/server/social-posts";

/**
 * Cancel a target that has not started (its job sees "cancelled" and stops), or one that did not go
 * out (failed, or unclear): `restorable` names it for Urungkan (../../../restore).
 */
export const POST: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const target = await targetInWorkspace(params.targetId, params.id, workspace.id);
  if (!target) return json({ error: "Target tidak ditemukan." }, { status: 404 });
  if (target.status === "queued") {
    await db.update(schema.publications).set({ status: "cancelled", updatedAt: new Date() })
      .where(and(eq(schema.publications.id, target.id), eq(schema.publications.status, "queued")));
    return json({ success: true, restorable: [] });
  }
  if (!["failed", "needs_action"].includes(target.status)) return json({ error: "Post yang sudah tayang atau sedang diunggah tidak bisa dibatalkan." }, { status: 409 });
  const restorable = await giveUpTargets([target]);
  if (!restorable.length) return json({ error: "Status post ini baru saja berubah. Muat ulang halamannya." }, { status: 409 });
  return json({ success: true, restorable });
};
