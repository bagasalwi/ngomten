import type { PageServerLoad } from "./$types";
import { listWorkspaceTemplates, workspaceLogoSize } from "@ngomten/content-engine";
import { hasLogoSize } from "@ngomten/template-engine";
import { databaseBrandKitStore } from "$lib/server/brand-kits";
import { listLayerTemplates } from "$lib/server/layer-templates";
import { templateUsageCounts } from "$lib/server/template-usage";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";

/** Workspace admins: the templates in use whose logo has a size, with what each saved itself. */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  const [all, size, usage, kits, layers] = await Promise.all([
    listWorkspaceTemplates(workspace.id, undefined, { asSaved: true }), workspaceLogoSize(workspace.id), templateUsageCounts(workspace.id),
    databaseBrandKitStore(workspace.id).list(), listLayerTemplates(workspace.id),
  ]);
  const templates = all.filter((template) => template.isActive);
  const kit = kits.find((row) => row.isDefault);
  return {
    size, usage,
    templates: templates.filter((template) => hasLogoSize(template.id)).map(({ id, name, type, defaultConfig }) => ({ id, name, type, defaultConfig: defaultConfig as Record<string, any> })),
    /** Active templates whose logo cannot be sized here. */
    without: templates.filter((template) => !hasLogoSize(template.id)).map((template) => template.name),
    hasBuilderDesigns: layers.length > 0,
    /** A default brand kit with a logo size of its own puts it on every new Reels. */
    kitWithSize: kit && Number(kit.config?.logo?.scale) > 0 ? kit.name : null,
  };
};
