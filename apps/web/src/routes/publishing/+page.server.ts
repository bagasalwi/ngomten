import type { PageServerLoad } from "./$types";
import { secretsConfigured } from "@mokusocial/publishing";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";
import { listSocialAccounts } from "$lib/server/social-accounts";
import { instagramWindowEnabled, tiktokEnabled, tiktokWindowEnabled } from "$lib/server/social-logins";

/** Akun publikasi: the workspace's Instagram and TikTok accounts (workspace admins). */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  return {
    accounts: await listSocialAccounts(workspace.id),
    enabled: secretsConfigured(),
    tiktokEnabled: tiktokEnabled(),
    tiktokWindow: tiktokWindowEnabled(),
    instagramWindow: instagramWindowEnabled(),
  };
};
