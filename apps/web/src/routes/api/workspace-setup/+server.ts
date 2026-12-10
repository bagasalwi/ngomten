import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@ngomten/database";
import { listWorkspaceTemplates, workspaceBrand } from "@ngomten/content-engine";
import { eq, inArray } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { isAppAdmin, requireWorkspaceAdmin } from "$lib/server/workspace";
import { validateWorkspaceName } from "$lib/server/workspace-admin";
import { databaseBrandKitStore } from "$lib/server/brand-kits";
import { saveWorkspaceSetup } from "$lib/server/workspace-setup";
import { setWorkspaceTemplateEnabled } from "$lib/server/workspace-templates";
import { saveCaptionVoice } from "$lib/server/setup-caption";
import { SETUP_TEMPLATE_IDS } from "$lib/setup-templates";

/**
 * "Siapkan workspace": { name?, brand: { logos, accounts, category, watermark }, style: { colours,
 * fonts }, newImages?, templates?, caption? } saves the workspace name (App Admin), the brand, the
 * default brand kit and, when sent, the designs in use and the caption voice of the active workspace.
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
    setTemplates: async (enabled) => {
      const [bank, own] = await Promise.all([
        db.select({ id: schema.templates.id, isActive: schema.templates.isActive }).from(schema.templates).where(inArray(schema.templates.id, [...SETUP_TEMPLATE_IDS])),
        listWorkspaceTemplates(workspace.id),
      ]);
      const isEnabled = new Map(own.map((template) => [template.id, template.isEnabled]));
      for (const template of bank) {
        const want = enabled.includes(template.id);
        // A design the App Admin turned off in the bank cannot be added; one already off stays off.
        if ((want && !template.isActive) || Boolean(isEnabled.get(template.id)) === want) continue;
        await setWorkspaceTemplateEnabled(workspace.id, template.id, want);
      }
    },
    saveCaption: (voice) => saveCaptionVoice(workspace.id, voice),
  });
  if (result.status !== 200) return json({ error: result.error, ...(result.field ? { field: result.field } : {}) }, { status: result.status });
  return json({ name: result.name, brand: result.brand, kit: result.kit });
};
