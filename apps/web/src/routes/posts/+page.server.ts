import type { PageServerLoad } from "./$types";
import type { StoryConnection } from "@ngomten/shared/src/story-settings";
import { requireWorkspace } from "$lib/server/workspace";
import { listPosts } from "$lib/server/social-posts";
import { listSocialAccounts } from "$lib/server/social-accounts";

/** Publikasi: the workspace's posts and each target's status, and how Instagram is connected (Ubah Story). */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  const [posts, accounts] = await Promise.all([listPosts(workspace.id, 50), listSocialAccounts(workspace.id)]);
  const ig = accounts.find((account: any) => account.platform === "instagram" && account.status !== "disconnected") as any;
  const instagram = ig ? {
    connection: (ig.metadata?.connection === "meta_token" ? "meta_token" : "session") as StoryConnection,
    username: (ig.username ?? null) as string | null,
    storyUnsupported: ig.metadata?.connection === "meta_token" && ig.metadata?.storyUnsupported === true,
  } : null;
  return { posts, accounts, instagram };
};
