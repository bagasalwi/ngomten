import type { PageServerLoad } from "./$types";
import type { StoryConnection } from "@ngomten/shared/src/story-settings";
import { requireWorkspace } from "$lib/server/workspace";
import { jsonObject } from "@ngomten/publishing";
import { listPosts } from "$lib/server/social-posts";
import { listSocialAccounts } from "$lib/server/social-accounts";

/** Publikasi: the workspace's posts and each target's status, the accounts' Story side (Ubah Story) and the Facebook Page. */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  const [posts, accounts] = await Promise.all([listPosts(workspace.id, 50), listSocialAccounts(workspace.id)]);
  const storyAccount = (platform: "instagram" | "facebook") => {
    const row = accounts.find((account) => account.platform === platform && account.status !== "disconnected");
    if (!row) return null;
    const metadata = jsonObject(row.metadata);
    const connection: StoryConnection = metadata.connection === "meta_token" ? "meta_token" : "session";
    return {
      connection,
      username: platform === "instagram" ? row.username ?? null : null,
      page: platform === "facebook" ? row.displayName : null,
      storyUnsupported: platform === "instagram" && connection === "meta_token" && metadata.storyUnsupported === true,
    };
  };
  const page = accounts.find((account) => account.platform === "facebook");
  return {
    posts, accounts,
    storyAccounts: { instagram: storyAccount("instagram"), facebook: storyAccount("facebook") },
    /** The Page "Kirim ke Facebook" sends to; null while none can be posted to. */
    facebookPage: page && page.status !== "disconnected" && page.status !== "needs_login" ? page.displayName : null,
  };
};
