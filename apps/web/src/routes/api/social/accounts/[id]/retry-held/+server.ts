import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { retryHeldTargets } from "$lib/server/social-posts";

/** Try again every post held while this account's session had ended (it is connected again). */
export const POST: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const [account] = await db.select({ id: schema.socialAccounts.id, status: schema.socialAccounts.status }).from(schema.socialAccounts)
    .where(and(eq(schema.socialAccounts.id, params.id), eq(schema.socialAccounts.workspaceId, workspace.id))).limit(1);
  if (!account) return json({ error: "Akun tidak ditemukan." }, { status: 404 });
  if (account.status !== "active") return json({ error: "Hubungkan ulang akun ini dulu." }, { status: 409 });
  return json({ retried: await retryHeldTargets(account.id, workspace.id) });
};
