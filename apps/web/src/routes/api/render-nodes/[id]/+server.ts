import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { requireAppAdmin } from "$lib/server/workspace";

/** DELETE — revoke a render node: its token stops working at once (its running task goes back to the server). */
export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  requireAppAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  await db.update(schema.renderNodes).set({ revokedAt: new Date() }).where(eq(schema.renderNodes.id, params.id));
  await db.update(schema.encodeTasks).set({ status: "failed", error: "Mesin render dicabut.", completedAt: new Date() }).where(and(eq(schema.encodeTasks.nodeId, params.id), eq(schema.encodeTasks.status, "claimed")));
  return json({ ok: true });
};
