import type { PageServerLoad } from "./$types";
import { REELS_CARD_ID, brandKitFromWorkspace } from "@mokusocial/template-engine";
import { workspaceBrand, workspaceTemplateDefaults } from "@mokusocial/content-engine";
import { brandKitService, databaseBrandKitStore } from "$lib/server/brand-kits";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";

export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  let kits: Awaited<ReturnType<ReturnType<typeof brandKitService>["list"]>> = [];
  let loadError = "";
  try {
    kits = await brandKitService(databaseBrandKitStore(workspace.id)).list();
  } catch (error) {
    console.error("Brand kit list failed", error);
    loadError = "Brand kit belum bisa dimuat. Pastikan migrasi 0014_brand_kits sudah dijalankan.";
  }
  // "Buat dari brand workspace": the workspace brand's colours over its Reels Card defaults.
  const reelsDefaults = await workspaceTemplateDefaults(workspace.id, REELS_CARD_ID).catch(() => ({}));
  const brand = await workspaceBrand(workspace.id);
  return { kits, loadError, brand, brandKit: brandKitFromWorkspace(brand, reelsDefaults) };
};
