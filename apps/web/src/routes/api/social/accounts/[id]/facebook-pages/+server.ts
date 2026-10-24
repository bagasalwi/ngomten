import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace, socialAccountInWorkspace } from "$lib/server/workspace";
import { readFacebookPages, saveFacebookPages } from "$lib/server/social-accounts";

/**
 * PUT { pages: [{ id, name, type }] } — the Facebook Pages saved on an Instagram account for
 * "Bagikan juga ke Facebook" (every member who posts may keep the list). Not secret: ids and names.
 */
export const PUT: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const account = await socialAccountInWorkspace(params.id, workspace.id);
  if (account.platform !== "instagram") return json({ error: "Page Facebook hanya untuk akun Instagram." }, { status: 400 });
  const body = await request.json().catch(() => null);
  const read = readFacebookPages(body?.pages);
  if ("error" in read) return json({ error: read.error }, { status: 400 });
  return json(await saveFacebookPages(account.id, { pages: read.pages }));
};
