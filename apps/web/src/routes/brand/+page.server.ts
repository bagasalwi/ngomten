import type { PageServerLoad } from "./$types";
import { REELS_CARD_ID, brandKitFromWorkspace } from "@mokusocial/template-engine";
import { workspaceBrand, workspaceTemplateDefaults } from "@mokusocial/content-engine";
import { brandKitService, databaseBrandKitStore } from "$lib/server/brand-kits";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";
import { listWorkspaceFonts } from "$lib/server/workspace-fonts";

/**
 * Workspace admins: the brand in one place. Identitas (logos, accounts, texts) and Gaya (the
 * palette and the brand kits). /templates/brand-kits redirects here (?tab=gaya).
 */
export const load: PageServerLoad = async ({ locals, url }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  const brand = await workspaceBrand(workspace.id);
  let kits: Awaited<ReturnType<ReturnType<typeof brandKitService>["list"]>> = [];
  let loadError = "";
  try {
    kits = await brandKitService(databaseBrandKitStore(workspace.id)).list();
  } catch (error) {
    console.error("Brand kit list failed", error);
    loadError = "Brand kit belum bisa dimuat. Pastikan migrasi 0014_brand_kits sudah dijalankan.";
  }
  // "Dari palet brand": the palette over the workspace's Reels Card defaults.
  const reelsDefaults = await workspaceTemplateDefaults(workspace.id, REELS_CARD_ID).catch(() => ({}));
  return {
    savedBrand: brand,
    kits,
    loadError,
    brandKit: brandKitFromWorkspace(brand, reelsDefaults),
    // Font sendiri (0048); empty until the table exists.
    fonts: await listWorkspaceFonts(workspace.id).catch(() => []),
    tab: url.searchParams.get("tab") === "gaya" ? "gaya" : "identitas",
  };
};
