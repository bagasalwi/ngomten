import type { PageServerLoad } from "./$types";
import { secretsConfigured } from "@ngomten/publishing";
import { requireWorkspace } from "$lib/server/workspace";
import { listSocialAccounts } from "$lib/server/social-accounts";
import { instagramWindowEnabled, tiktokEnabled, tiktokWindowEnabled } from "$lib/server/social-logins";

/** Siapkan publikasi: the guided connect for Instagram (Meta token) and TikTok. Connecting is for admins. */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace, membership } = requireWorkspace(locals);
  const isAdmin = membership.role === "admin";
  return {
    isAdmin,
    accounts: isAdmin ? await listSocialAccounts(workspace.id) : [],
    enabled: secretsConfigured(),
    metaToken: process.env.SOCIAL_META_TOKEN === "1",
    tiktokEnabled: tiktokEnabled(),
    tiktokWindow: tiktokWindowEnabled(),
    instagramWindow: instagramWindowEnabled(),
  };
};
