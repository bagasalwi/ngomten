import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace, requireWorkspaceAdmin } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { fontInWorkspace, fontUsage, removeWorkspaceFont, renameWorkspaceFont } from "$lib/server/workspace-fonts";

/** GET — { uses }: how many designs and defaults of the workspace name this font. */
export const GET: RequestHandler = async ({ locals, params }) => {
  const font = await fontInWorkspace(requireWorkspace(locals).workspace.id, params.id);
  return json({ id: font.id, uses: await fontUsage(font) });
};

/** PATCH { name } — the name shown in font menus (workspace admins). */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const font = await fontInWorkspace(workspace.id, params.id);
  const body = await request.json().catch(() => ({}));
  return json({ id: font.id, name: await renameWorkspaceFont(font, body?.name) });
};

/** DELETE — removes the font and its file (workspace admins). Designs that used it fall back to Inter. */
export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  await removeWorkspaceFont(await fontInWorkspace(workspace.id, params.id));
  return json({ success: true });
};
