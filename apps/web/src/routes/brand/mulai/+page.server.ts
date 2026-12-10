import type { PageServerLoad } from "./$types";
import { listWorkspaceTemplates, workspaceBrand } from "@ngomten/content-engine";
import { getActiveCaptionProfile } from "@ngomten/database";
import { STARTER_CAPTION_PROFILE } from "@ngomten/caption-engine";
import { setupStyleFrom } from "@ngomten/template-engine";
import { brandKitService, databaseBrandKitStore } from "$lib/server/brand-kits";
import { isAppAdmin, requireWorkspaceAdminPage } from "$lib/server/workspace";
import { SETUP_TEMPLATE_IDS } from "$lib/setup-templates";

/**
 * "Siapkan workspace": the guided setup of the active workspace (workspace admins). It starts
 * from what is saved, so running it again edits the brand instead of starting over.
 */
export const load: PageServerLoad = async ({ locals }) => {
  const { user, workspace } = requireWorkspaceAdminPage(locals);
  const brand = await workspaceBrand(workspace.id);
  const [kits, templates, profile] = await Promise.all([
    brandKitService(databaseBrandKitStore(workspace.id)).list().catch(() => []),
    listWorkspaceTemplates(workspace.id),
    getActiveCaptionProfile(workspace.id),
  ]);
  const defaultKit = kits.find((kit) => kit.isDefault) ?? null;
  return {
    savedBrand: brand,
    style: setupStyleFrom(brand, defaultKit?.config),
    /** The default kit the wizard updates (its logo and footer settings stay); none: it makes one. */
    defaultKit: defaultKit ? { name: defaultKit.name, config: defaultKit.config } : null,
    canRename: isAppAdmin(user),
    /** The offered designs: on in this workspace, or not available (turned off in the bank). */
    templates: templates.filter((template) => SETUP_TEMPLATE_IDS.includes(template.id))
      .map((template) => ({ id: template.id, name: template.bankName, type: template.type, isEnabled: template.isEnabled, bankActive: template.bankActive })),
    /** What the caption step starts from: the active profile, or the starter one made on save. */
    caption: {
      styleInstruction: (profile ?? STARTER_CAPTION_PROFILE).styleInstruction ?? "",
      footerInstruction: (profile ?? STARTER_CAPTION_PROFILE).footerInstruction ?? "",
      disclaimer: (profile ?? STARTER_CAPTION_PROFILE).disclaimer ?? "",
      language: (profile ?? STARTER_CAPTION_PROFILE).language || "id",
    },
  };
};
