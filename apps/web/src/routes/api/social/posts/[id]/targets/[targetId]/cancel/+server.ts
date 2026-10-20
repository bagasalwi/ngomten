import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { targetInWorkspace } from "$lib/server/social-posts";

/** Cancel a target that has not started (its job sees "cancelled" and stops). */
export const POST: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const target = await targetInWorkspace(params.targetId, params.id, workspace.id);
  if (!target) return json({ error: "Target tidak ditemukan." }, { status: 404 });
  if (target.status !== "queued") return json({ error: "Hanya post yang belum diunggah yang bisa dibatalkan." }, { status: 409 });
  await db.update(schema.publications).set({ status: "cancelled", updatedAt: new Date() })
    .where(and(eq(schema.publications.id, target.id), eq(schema.publications.status, "queued")));
  return json({ success: true });
};
