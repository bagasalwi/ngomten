import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { LIMITS, rateLimited } from "$lib/server/rate-limit";
import { contentEngine } from "@mokusocial/content-engine";
import { JobType } from "@mokusocial/shared";
import { articleSourceFor } from "$lib/server/article-source";

/** Bedah (again): read the content's source article; empty page fields are filled, written ones kept. */
export const POST: RequestHandler = async ({ params, locals, request, url }) => {
  const { user, workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  await contentInWorkspace(params.id, workspace.id);
  if (rateLimited(`bedah:${user.id}`, LIMITS.sourceDrafts)) return json({ error: "Terlalu banyak bedah dalam satu jam. Coba lagi nanti." }, { status: 429 });
  if (!(await articleSourceFor(params.id))) return json({ error: "Konten ini tidak berasal dari artikel." }, { status: 400 });
  await contentEngine.enqueueJob(JobType.CONTENT_BEDAH, { contentId: params.id });
  return json({ queued: true });
};
