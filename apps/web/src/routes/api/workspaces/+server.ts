import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireAppAdmin } from "$lib/server/workspace";
import { createWorkspace, listWorkspacesWithMembers, slugify, slugTaken, validateWorkspaceName, validateWorkspaceSlug } from "$lib/server/workspace-admin";

/** App Admin: every workspace with its members. */
export const GET: RequestHandler = async ({ locals }) => {
  requireAppAdmin(locals);
  return json({ workspaces: await listWorkspacesWithMembers() });
};

/** App Admin: create a workspace { name, slug? }; all templates start enabled with empty defaults. */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  requireAppAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const nameError = validateWorkspaceName(body?.name);
  if (nameError) return json({ error: nameError, fields: { name: nameError } }, { status: 400 });
  const name = String(body.name).trim();
  const slug = typeof body?.slug === "string" && body.slug.trim() ? body.slug.trim().toLowerCase() : slugify(name);
  const slugError = validateWorkspaceSlug(slug);
  if (slugError) return json({ error: slugError, fields: { slug: slugError } }, { status: 400 });
  if (await slugTaken(slug)) return json({ error: "Slug sudah dipakai workspace lain.", fields: { slug: "Slug sudah dipakai workspace lain." } }, { status: 409 });
  const workspace = await createWorkspace({ name, slug });
  return json({ workspace: { ...workspace, members: [] } }, { status: 201 });
};
