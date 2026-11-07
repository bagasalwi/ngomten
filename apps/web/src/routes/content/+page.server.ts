import type { PageServerLoad } from "./$types";
import { listContents, parseDownloaded, parseKind, parseSort, parseStage } from "$lib/server/content-list";
import { requireWorkspace } from "$lib/server/workspace";

/** The table or the thumbnail grid, remembered per browser. */
const CONTENT_VIEW_COOKIE = "mokusocial_content_view";

export const load: PageServerLoad = async ({ url, locals, cookies }) => {
  const { workspace } = requireWorkspace(locals);
  const stage = parseStage(url.searchParams.get("stage"));
  const kind = parseKind(url.searchParams.get("kind"));
  const sort = parseSort(url.searchParams.get("sort"));
  const q = url.searchParams.get("q") || "";
  const downloadedFilter = parseDownloaded(url.searchParams.get("downloaded"));
  const downloaded = downloadedFilter === undefined ? "all" : downloadedFilter ? "yes" : "no";
  const view = cookies.get(CONTENT_VIEW_COOKIE) === "grid" ? "grid" : "table";
  return { ...(await listContents({ workspaceId: workspace.id, stage, kind, sort, q, downloaded: downloadedFilter, limit: 24 })), stage, kind, sort, q, downloaded, view };
};
