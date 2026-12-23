import type { PageServerLoad } from "./$types";
import { listSourceDrafts, listSourceMonitors, listWorkspaceTemplates, sourceDraftTopics } from "@ngomten/content-engine";
import { isSourceMonitorsPaused } from "@ngomten/database";
import { requireWorkspace } from "$lib/server/workspace";

/** Draft sumber: feed items waiting to become content (every workspace member). */
export const load: PageServerLoad = async ({ locals, url }) => {
  const { workspace, membership } = requireWorkspace(locals);
  const monitorId = url.searchParams.get("monitor") || undefined;
  const [first, monitors, templates, topics, paused] = await Promise.all([
    listSourceDrafts(workspace.id, { status: "inbox", monitorId, limit: 40 }),
    listSourceMonitors(workspace.id),
    listWorkspaceTemplates(workspace.id),
    // "Topik ramai" is a nicety: the page still opens if it fails.
    sourceDraftTopics(workspace.id).catch((error) => { console.warn("[source-drafts] topics failed:", error?.message || error); return []; }),
    // The "Sumber otomatis" switch: off means no new article can appear here.
    isSourceMonitorsPaused(workspace.id).catch(() => false),
  ]);
  return {
    drafts: first.items, total: first.total, monitorId: monitorId || "",
    monitors: monitors.map((monitor) => ({ id: monitor.id, label: monitor.label, inbox: monitor.counts.inbox })),
    canManageSources: membership.role === "admin",
    paused,
    topics: topics.map((topic) => ({
      label: topic.label, sources: topic.sources, articles: topic.articles, latestAt: topic.latestAt.toISOString(), leadId: topic.leadId,
      drafts: topic.drafts.map((draft) => ({ id: draft.id, title: draft.title, url: draft.url, source: draft.source, status: draft.status, at: draft.at.toISOString(), duplicateOf: draft.duplicateOf })),
    })),
    // "Jadikan konten" starts from one of the workspace's image templates.
    templates: templates.map((template: any) => ({ id: template.id, name: template.name, isActive: template.isActive, defaultConfig: template.defaultConfig || {} })),
  };
};
