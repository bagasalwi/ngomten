import type { PageServerLoad } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { listPosts } from "$lib/server/social-posts";
import { listSocialAccounts } from "$lib/server/social-accounts";

/** Publikasi: the workspace's posts and each target's status. */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  const [posts, accounts] = await Promise.all([listPosts(workspace.id, 50), listSocialAccounts(workspace.id)]);
  return { posts, accounts };
};
