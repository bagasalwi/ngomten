import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, eq, inArray } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin, socialAccountInWorkspace } from "$lib/server/workspace";
import { disconnectAccount } from "$lib/server/social-accounts";
import { audit } from "$lib/server/members";

/** Disconnect: the encrypted session, password and proxy are deleted; queued targets are cancelled. */
export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const account = await socialAccountInWorkspace(params.id, workspace.id);
  await disconnectAccount(account.id);
  await db.update(schema.publications).set({ status: "cancelled", error: "Akun diputus sebelum post ini diunggah.", updatedAt: new Date() })
    .where(and(eq(schema.publications.socialAccountId, account.id), inArray(schema.publications.status, ["queued"])));
  await audit("social.account_disconnected", workspace.id, user.id, { platform: account.platform });
  return json({ success: true });
};
