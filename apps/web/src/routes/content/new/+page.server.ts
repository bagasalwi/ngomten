import type { PageServerLoad } from "./$types";
import { EASY_IMAGE_TEMPLATES } from "@mokusocial/template-engine";
import { listWorkspaceTemplates } from "@mokusocial/content-engine";
import { db, schema } from "@mokusocial/database";
import { count, eq } from "drizzle-orm";
import { requireWorkspace } from "$lib/server/workspace";
import { EDITOR_MODE_COOKIE, resolveEditorMode } from "$lib/editor-mode";

/**
 * This workspace's templates: the ones it enabled (and the bank has active) are the only choices,
 * under its own names; their saved defaults make the picker preview what a new output looks like.
 */
export const load: PageServerLoad = async ({ locals, cookies }) => {
  const { user, workspace, membership } = requireWorkspace(locals);
  const templates = await listWorkspaceTemplates(workspace.id);
  const easyIds = new Set(EASY_IMAGE_TEMPLATES.map((template) => template.id as string));
  const enabled = templates.filter((row) => row.isActive);
  // How often each template was used in this workspace: easy mode pre-selects the most used one.
  const uses = await db.select({ templateId: schema.contentOutputs.templateId, uses: count() })
    .from(schema.contentOutputs)
    .innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
    .where(eq(schema.contents.workspaceId, workspace.id))
    .groupBy(schema.contentOutputs.templateId);
  return {
    templateDefaults: Object.fromEntries(enabled.filter((row) => easyIds.has(row.id)).map((row) => [row.id, row.defaultConfig || {}])) as Record<string, Record<string, any>>,
    // Every template choice here (easy mode, "Buat juga") offers only these, in the workspace's order.
    workspaceTemplates: templates.map(({ id, name, isActive }) => ({ id, name, isActive })),
    // Easy creation: enabled templates only, with the workspace default for real thumbnails.
    easyTemplates: enabled.map(({ id, name, type, defaultConfig }) => ({ id, name, type, defaultConfig: defaultConfig || {} })),
    templateUses: Object.fromEntries(uses.filter((row) => row.templateId && enabled.some((template) => template.id === row.templateId)).map((row) => [row.templateId, Number(row.uses)])) as Record<string, number>,
    editorMode: resolveEditorMode(cookies.get(EDITOR_MODE_COOKIE), user.id, membership.role),
  };
};
