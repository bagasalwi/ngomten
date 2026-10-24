import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { linkBioFor, saveLinkBio, validateLinkBio } from "$lib/server/link-bio";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";

export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  return json({ linkBio: await linkBioFor(workspace.id) });
};

/** Workspace admins save the link-in-bio page (on/off, description, links, latest posts). */
export const PUT: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const result = validateLinkBio(body?.linkBio ?? body);
  if ("error" in result) return json({ error: result.error }, { status: 400 });
  await saveLinkBio(workspace.id, result);
  return json({ linkBio: result });
};
