import type { PageServerLoad } from "./$types";
import { listSourceDrafts, listSourceMonitors, listWorkspaceTemplates } from "@mokusocial/content-engine";
import { requireWorkspace } from "$lib/server/workspace";

/** Draft sumber: feed items waiting to become content (every workspace member). */
export const load: PageServerLoad = async ({ locals, url }) => {
  const { workspace, membership } = requireWorkspace(locals);
  const monitorId = url.searchParams.get("monitor") || undefined;
  const [first, monitors, templates] = await Promise.all([
    listSourceDrafts(workspace.id, { status: "inbox", monitorId, limit: 40 }),
    listSourceMonitors(workspace.id),
    listWorkspaceTemplates(workspace.id),
  ]);
  return {
    drafts: first.items, total: first.total, monitorId: monitorId || "",
    monitors: monitors.map((monitor) => ({ id: monitor.id, label: monitor.label, inbox: monitor.counts.inbox })),
    canManageSources: membership.role === "admin",
    // "Jadikan konten" starts from one of the workspace's image templates.
    templates: templates.map((template: any) => ({ id: template.id, name: template.name, isActive: template.isActive, defaultConfig: template.defaultConfig || {} })),
  };
};
