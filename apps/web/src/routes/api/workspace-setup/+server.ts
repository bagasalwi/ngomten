import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@ngomten/database";
import { workspaceBrand } from "@ngomten/content-engine";
import { eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { isAppAdmin, requireWorkspaceAdmin } from "$lib/server/workspace";
import { validateWorkspaceName } from "$lib/server/workspace-admin";
import { databaseBrandKitStore } from "$lib/server/brand-kits";
import { saveWorkspaceSetup } from "$lib/server/workspace-setup";

/**
 * "Siapkan workspace": { name?, brand: { logos, accounts }, style: { colours, fonts } } saves the
 * workspace name (App Admin), the brand and the default brand kit of the active workspace.
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { user, workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const result = await saveWorkspaceSetup(body, {
    workspaceName: workspace.name, canRename: isAppAdmin(user), userId: user.id, validateName: validateWorkspaceName,
  }, {
    loadBrand: () => workspaceBrand(workspace.id),
    saveBrand: async (brand) => { await db.update(schema.workspaces).set({ brand, updatedAt: new Date() }).where(eq(schema.workspaces.id, workspace.id)); },
    rename: async (name) => { await db.update(schema.workspaces).set({ name, updatedAt: new Date() }).where(eq(schema.workspaces.id, workspace.id)); },
    kits: databaseBrandKitStore(workspace.id),
  });
  if (result.status !== 200) return json({ error: result.error, ...(result.field ? { field: result.field } : {}) }, { status: result.status });
  return json({ name: result.name, brand: result.brand, kit: result.kit });
};
