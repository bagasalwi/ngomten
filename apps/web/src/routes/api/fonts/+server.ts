import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace, requireWorkspaceAdmin } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { addWorkspaceFont, listWorkspaceFonts } from "$lib/server/workspace-fonts";

/** GET — the workspace's own fonts (any member: they are choices in every font menu). */
export const GET: RequestHandler = async ({ locals }) => json({ fonts: await listWorkspaceFonts(requireWorkspace(locals).workspace.id) });

/**
 * POST multipart { file, name? } — Unggah font (workspace admins): WOFF2, WOFF, TTF or OTF up to
 * 5 MB, checked by its first bytes. The same file twice answers the font already there.
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const form = await request.formData();
  const file = form.get("file");
  const { font, reused } = await addWorkspaceFont(workspace.id, user.id, file instanceof File ? file : null, form.get("name"));
  return json({ font: { id: font.id, name: font.name, format: font.format, sizeBytes: font.sizeBytes, createdAt: font.createdAt }, reused }, { status: reused ? 200 : 201 });
};
