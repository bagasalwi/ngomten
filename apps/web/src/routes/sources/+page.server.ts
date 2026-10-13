import type { PageServerLoad } from "./$types";
import { redirect } from "@sveltejs/kit";
import { requireAdmin } from "$lib/server/auth";
import { listSourceMonitors, nextPollAt } from "@mokusocial/content-engine";
import { monitorKinds, requestSourceMonitorPoll } from "$lib/server/source-monitors";

export const load: PageServerLoad = async ({ locals }) => {
  try { await requireAdmin((locals as any).user || null); } catch { throw redirect(303, "/dashboard"); }
  const kinds = monitorKinds();
  let monitors;
  try {
    monitors = await listSourceMonitors();
  } catch (error) {
    // Before migration 0013 is applied the tables do not exist; show the page with a notice.
    console.warn("[sources] Unable to load source monitors:", error);
    return { monitors: [], kinds, setupError: "Tabel sumber otomatis belum tersedia. Jalankan migrasi database 0013_source_monitors.sql." };
  }
  // Self-heal: if the poll chain was lost (e.g. a database outage exhausted its retries), queue it again.
  const next = nextPollAt(monitors, new Date());
  if (next) await requestSourceMonitorPoll(next).catch((error) => console.warn("[sources] Unable to queue source monitor poll:", error));
  return { monitors, kinds, setupError: "" };
};
