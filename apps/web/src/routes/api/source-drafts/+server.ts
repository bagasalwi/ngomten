import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { listSourceDrafts, type SourceDraftStatus } from "@mokusocial/content-engine";
import { requireWorkspace } from "$lib/server/workspace";

const STATUSES: SourceDraftStatus[] = ["inbox", "dismissed", "created"];

/** Draft sumber of the workspace: ?status=inbox|dismissed|created&monitor=&q=&offset= */
export const GET: RequestHandler = async ({ locals, url }) => {
  const { workspace } = requireWorkspace(locals);
  const status = STATUSES.find((value) => value === url.searchParams.get("status")) ?? "inbox";
  const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
  return json(await listSourceDrafts(workspace.id, {
    status, monitorId: url.searchParams.get("monitor") || undefined, q: (url.searchParams.get("q") || "").slice(0, 200), limit: 40, offset,
  }));
};
