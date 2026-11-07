import type { PageServerLoad } from "./$types";
import { secretsConfigured } from "@mokusocial/publishing";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";
import { listSocialAccounts } from "$lib/server/social-accounts";
import { heldCounts } from "$lib/server/social-posts";
import { instagramWindowEnabled, tiktokEnabled, tiktokWindowEnabled } from "$lib/server/social-logins";
import { workspacePrefs } from "$lib/server/workspace-prefs";

/** Akun publikasi: the workspace's Instagram and TikTok accounts (workspace admins). */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  return {
    accounts: await listSocialAccounts(workspace.id),
    // Posts held while an account's session had ended, per account (retried together).
    held: await heldCounts(workspace.id),
    enabled: secretsConfigured(),
    tiktokEnabled: tiktokEnabled(),
    tiktokWindow: tiktokWindowEnabled(),
    instagramWindow: instagramWindowEnabled(),
    primaryActionAfterRender: (await workspacePrefs(workspace.id)).primaryActionAfterRender,
  };
};
