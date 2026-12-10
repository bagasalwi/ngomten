import type { PageServerLoad } from "./$types";
import { workspaceBrand } from "@ngomten/content-engine";
import { setupStyleFrom } from "@ngomten/template-engine";
import { brandKitService, databaseBrandKitStore } from "$lib/server/brand-kits";
import { isAppAdmin, requireWorkspaceAdminPage } from "$lib/server/workspace";

/**
 * "Siapkan workspace": the guided setup of the active workspace (workspace admins). It starts
 * from what is saved, so running it again edits the brand instead of starting over.
 */
export const load: PageServerLoad = async ({ locals }) => {
  const { user, workspace } = requireWorkspaceAdminPage(locals);
  const brand = await workspaceBrand(workspace.id);
  const kits = await brandKitService(databaseBrandKitStore(workspace.id)).list().catch(() => []);
  const defaultKit = kits.find((kit) => kit.isDefault) ?? null;
  return {
    savedBrand: brand,
    style: setupStyleFrom(brand, defaultKit?.config),
    /** The default kit the wizard updates (its logo and footer settings stay); none: it makes one. */
    defaultKit: defaultKit ? { name: defaultKit.name, config: defaultKit.config } : null,
    canRename: isAppAdmin(user),
  };
};
