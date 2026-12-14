import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { listWorkspaceTemplates } from "@ngomten/content-engine";
import { requireWorkspace } from "$lib/server/workspace";
import { listLayerTemplates } from "$lib/server/layer-templates";
import { templateUsageCounts } from "$lib/server/template-usage";
import { frequentTemplateIds, orderByUsage } from "$lib/template-usage";
import { defaultTemplateFor, OUTPUT_FORMATS, templatesForFormat } from "$lib/output-formats";

/**
 * The choices of Buat konten for clients without the page (the Android app): per output format,
 * the templates this workspace enabled (its own builder designs first, "Sering dipakai" next, as on
 * /content/new) and the one picked by default. Send the picks as `outputs` to POST /api/content.
 */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  const [rows, layers, usage] = await Promise.all([listWorkspaceTemplates(workspace.id), listLayerTemplates(workspace.id), templateUsageCounts(workspace.id)]);
  const workspaceTemplates = orderByUsage(rows, (row) => row.id, usage).map(({ id, name, isActive }) => ({ id, name, isActive }));
  const layerChoices = layers.map(({ id, name, doc }) => ({ id, name, pages: 1 + (doc.pages?.length ?? 0), format: doc.format }));
  const frequent = new Set(frequentTemplateIds(usage));
  return json({
    formats: OUTPUT_FORMATS.map((format) => ({
      id: format.id,
      label: format.label,
      hint: format.hint,
      defaultTemplateId: defaultTemplateFor(format.id, workspaceTemplates) ?? null,
      templates: templatesForFormat(format.id, workspaceTemplates, layerChoices).map((template) => ({ ...template, frequent: frequent.has(template.id) })),
    })),
  }, { headers: { "Cache-Control": "no-store" } });
};
