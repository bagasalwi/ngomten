import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { publicationInWorkspace, requireWorkspace } from "$lib/server/workspace";

export const POST: RequestHandler = async ({ params, locals }) => {
  await publicationInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  return json({ success: false, error: "Publishing is disabled. Download rendered files from the content workspace." }, { status: 410 });
};
