import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { listSocialAccounts } from "$lib/server/social-accounts";

/** The workspace's social accounts (safe view: no session, password or proxy credentials). */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  return json({ accounts: await listSocialAccounts(workspace.id) });
};
