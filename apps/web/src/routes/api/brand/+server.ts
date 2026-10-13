import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { workspaceBrand } from "@mokusocial/content-engine";
import { BRAND_KEYS, normalizeBrand, storedBrand, validateBrand } from "@mokusocial/template-engine";
import { eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace, requireWorkspaceAdmin } from "$lib/server/workspace";

/** The active workspace's brand identity (every member: previews and editors draw it). */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  return json({ brand: await workspaceBrand(workspace.id) });
};

/**
 * Workspace admins save the brand: logos (uploads via /api/branding/upload), social handles,
 * texts and colours. Unknown keys are ignored; missing keys keep their saved value.
 */
export const PUT: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const input = body && typeof body === "object" && !Array.isArray(body) ? (body.brand ?? body) : null;
  const issue = validateBrand(input);
  if (issue) return json({ error: issue }, { status: 400 });
  const current = await workspaceBrand(workspace.id);
  const next = normalizeBrand({ ...current, ...Object.fromEntries(BRAND_KEYS.filter((key) => input[key] !== undefined && input[key] !== null).map((key) => [key, input[key]])) }, workspace.name);
  await db.update(schema.workspaces).set({ brand: storedBrand(next), updatedAt: new Date() }).where(eq(schema.workspaces.id, workspace.id));
  return json({ brand: next });
};
