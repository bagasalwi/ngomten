import type { PageServerLoad } from "./$types";
import { listSourceMonitors, listWorkspaceTemplates, nextPollForAllWorkspaces } from "@mokusocial/content-engine";
import { monitorKinds, requestSourceMonitorPoll } from "$lib/server/source-monitors";
import { isSourceMonitorsPaused } from "@mokusocial/database";
import { healWeeklyReleasesPoll, weeklyReleaseOverview, type WeeklyReleaseOverview } from "$lib/server/weekly-releases";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";

/** Rilis minggu ini for the card; null (with a notice) before migration 0037 is applied. */
async function weeklyReleases(workspaceId: string): Promise<{ weeklyReleases: WeeklyReleaseOverview | null; weeklySetupError: string }> {
  try {
    const overview = await weeklyReleaseOverview(workspaceId);
    await healWeeklyReleasesPoll().catch((error) => console.warn("[sources] Unable to queue weekly releases poll:", error));
    return { weeklyReleases: overview, weeklySetupError: "" };
  } catch (error) {
    console.warn("[sources] Unable to load weekly releases:", error);
    return { weeklyReleases: null, weeklySetupError: "Tabel Rilis minggu ini belum tersedia. Jalankan migrasi database 0037_weekly_releases.sql." };
  }
}

export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  const kinds = monitorKinds();
  // Per-source outputs offer only the templates this workspace enabled.
  const workspaceTemplates = (await listWorkspaceTemplates(workspace.id)).map(({ id, name, isActive }) => ({ id, name, isActive }));
  const weekly = await weeklyReleases(workspace.id);
  // The workspace's "Sumber otomatis" switch (off: nothing is checked, each monitor keeps its state).
  const paused = await isSourceMonitorsPaused(workspace.id).catch(() => false);
  let monitors;
  try {
    monitors = await listSourceMonitors(workspace.id);
  } catch (error) {
    // Before migration 0013 is applied the tables do not exist; show the page with a notice.
    console.warn("[sources] Unable to load source monitors:", error);
    return { monitors: [], kinds, workspaceTemplates, paused, ...weekly, setupError: "Tabel sumber otomatis belum tersedia. Jalankan migrasi database 0013_source_monitors.sql." };
  }
  // Self-heal: if the poll chain was lost (e.g. a database outage exhausted its retries), queue it again.
  // One poll job serves the monitors of every workspace.
  const next = await nextPollForAllWorkspaces(new Date()).catch(() => null);
  if (next) await requestSourceMonitorPoll(next).catch((error) => console.warn("[sources] Unable to queue source monitor poll:", error));
  return { monitors, kinds, workspaceTemplates, paused, ...weekly, setupError: "" };
};
