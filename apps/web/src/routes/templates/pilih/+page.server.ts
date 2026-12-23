import type { PageServerLoad } from "./$types";
import { listSourceMonitors, listWorkspaceTemplates } from "@ngomten/content-engine";
import { isSourceMonitorsPaused } from "@ngomten/database";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";
import { templateUsageCounts } from "$lib/server/template-usage";
import { weeklyReleaseOverview } from "$lib/server/weekly-releases";
import { REQUIRED_SETUP_TEMPLATES } from "$lib/setup-templates";

/**
 * What makes content with a template by itself, so an admin sees it before turning the template
 * off: automatic drafts (Classic White), Sumber otomatis with outputs, Rilis minggu ini.
 */
async function automaticUses(workspaceId: string): Promise<Record<string, string[]>> {
  const uses: Record<string, string[]> = {};
  const add = (id: string | null | undefined, text: string) => { if (id) (uses[id] ??= []).push(text); };
  for (const id of REQUIRED_SETUP_TEMPLATES) add(id, "draft otomatis");
  // Both have tables of their own that an older database may miss: the page works without them.
  const [monitors, weekly, paused] = await Promise.all([
    listSourceMonitors(workspaceId).catch(() => []), weeklyReleaseOverview(workspaceId).catch(() => null), isSourceMonitorsPaused(workspaceId).catch(() => false),
  ]);
  const bySource = new Map<string, number>();
  for (const monitor of monitors) {
    if (paused || !monitor.isActive) continue;
    const outputs = ((monitor.options as Record<string, any> | null)?.outputs || []) as Array<{ templateId?: string }>;
    for (const id of new Set(outputs.map((output) => output.templateId))) if (id) bySource.set(id, (bySource.get(id) ?? 0) + 1);
  }
  for (const [id, count] of bySource) add(id, `${count} sumber otomatis`);
  if (weekly?.settings.enabled) add(weekly.effectiveTemplateId, "Rilis minggu ini");
  return uses;
}

/** Workspace admins: the whole bank with this workspace's choice ticked. */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  const [templates, usage, automatic] = await Promise.all([listWorkspaceTemplates(workspace.id), templateUsageCounts(workspace.id), automaticUses(workspace.id)]);
  return {
    templates: templates.filter((template) => template.bankActive || template.isEnabled)
      .map(({ id, name, type, defaultConfig, isEnabled, bankActive }) => ({ id, name, type, defaultConfig: (defaultConfig || {}) as Record<string, any>, isEnabled, bankActive })),
    usage, automatic,
  };
};
