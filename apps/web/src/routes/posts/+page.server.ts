import type { PageServerLoad } from "./$types";
import type { StoryConnection } from "@ngomten/shared/src/story-settings";
import { requireWorkspace } from "$lib/server/workspace";
import { jsonObject } from "@ngomten/publishing";
import { postList } from "$lib/server/post-list";
import { parsePostView } from "$lib/post-row";
import { listSocialAccounts } from "$lib/server/social-accounts";

/** Publikasi: the workspace's posts and each target's status, the accounts' Story side (Ubah Story) and where a post that is out can still be sent. */
export const load: PageServerLoad = async ({ locals, url }) => {
  const { workspace } = requireWorkspace(locals);
  // ?status=scheduled|trouble|live, ?q=, ?n= (how many: "Muat lagi" asks for a longer list).
  const view = parsePostView(url.searchParams.get("status")), q = (url.searchParams.get("q") || "").trim();
  const [list, accounts] = await Promise.all([
    postList({ workspaceId: workspace.id, view, q, limit: Number(url.searchParams.get("n")) || undefined }),
    listSocialAccounts(workspace.id),
  ]);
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
  const usable = (platform: "instagram" | "facebook") => accounts.find((account) => account.platform === platform && account.status !== "disconnected" && account.status !== "needs_login");
  const instagram = usable("instagram"), page = usable("facebook");
  return {
    ...list, view, q, accounts,
    storyAccounts: { instagram: storyAccount("instagram"), facebook: storyAccount("facebook") },
    /** Who "Kirim ke Instagram" and "Kirim ke Facebook" send to; null while none can be posted to. */
    sendAccounts: { instagram: instagram ? `@${instagram.username}` : null, facebook: page ? page.displayName : null },
  };
};
