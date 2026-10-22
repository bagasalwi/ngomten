import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { listSocialAccounts } from "$lib/server/social-accounts";
import { PostInputError, publishSelection } from "$lib/server/social-posts";

/** The editor's Publikasikan dialog: this output's measured render files, the newest caption, the accounts. */
export const GET: RequestHandler = async ({ params, locals }) => {
  const { workspace } = requireWorkspace(locals);
  const [selected, accounts] = await Promise.all([
    publishSelection(params.id, workspace.id).catch((cause) => { if (cause instanceof PostInputError) throw error(409, cause.message); throw cause; }),
    listSocialAccounts(workspace.id),
  ]);
  if (!selected) throw error(404, "Output ini belum dirender.");
  return json({ selected, accounts });
};
