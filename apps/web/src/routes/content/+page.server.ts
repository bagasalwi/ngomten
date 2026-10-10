import type { PageServerLoad } from "./$types";
import { listContents, parseStage } from "$lib/server/content-list";

export const load: PageServerLoad = async ({ url }) => {
  const stage = parseStage(url.searchParams.get("stage"));
  const q = url.searchParams.get("q") || "";
  return { ...(await listContents({ stage, q, limit: 24 })), stage, q };
};
