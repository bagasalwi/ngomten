import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { listSocialAccounts } from "$lib/server/social-accounts";
import { PostInputError, publishSelection } from "$lib/server/social-posts";
import { workspacePrefs } from "$lib/server/workspace-prefs";

/** The editor's Publikasikan dialog: this output's measured render files, the newest caption, the accounts, the Story defaults. */
export const GET: RequestHandler = async ({ params, locals }) => {
  const { workspace } = requireWorkspace(locals);
  const [selected, accounts, prefs] = await Promise.all([
    publishSelection(params.id, workspace.id).catch((cause) => { if (cause instanceof PostInputError) throw error(409, cause.message); throw cause; }),
    listSocialAccounts(workspace.id),
    workspacePrefs(workspace.id),
  ]);
  if (!selected) throw error(404, "Desain ini belum dirender.");
  return json({ selected, accounts, storyDefaults: prefs.storyDefaults });
};
