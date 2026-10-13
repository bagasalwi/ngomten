import type { PageServerLoad } from "./$types";
import { listContents, parseStage } from "$lib/server/content-list";
import { requireWorkspace } from "$lib/server/workspace";

export const load: PageServerLoad = async ({ url, locals }) => {
  const { workspace } = requireWorkspace(locals);
  const stage = parseStage(url.searchParams.get("stage"));
  const q = url.searchParams.get("q") || "";
  return { ...(await listContents({ workspaceId: workspace.id, stage, q, limit: 24 })), stage, q };
};
