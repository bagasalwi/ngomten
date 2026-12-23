import type { PageServerLoad } from "./$types";
import { decryptSecret, isMetaSecret, metaQuota, secretsConfigured } from "@ngomten/publishing";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";
import { accountRow, connectionOf, listSocialAccounts } from "$lib/server/social-accounts";
import { heldCounts } from "$lib/server/social-posts";
import { instagramWindowEnabled, tiktokEnabled, tiktokWindowEnabled } from "$lib/server/social-logins";
import { workspacePrefs } from "$lib/server/workspace-prefs";

/** Meta's 24-hour API post count for a token account; null when it can't be read within 3 s. */
async function tokenQuota(workspaceId: string): Promise<{ used: number; limit: number } | null> {
  try {
    const row = await accountRow(workspaceId, "instagram");
    if (!row?.secretData || connectionOf(row.metadata) !== "meta_token" || row.status === "needs_login") return null;
    const secret = decryptSecret<unknown>(row.secretData);
    if (!isMetaSecret(secret)) return null;
    const signal = AbortSignal.timeout(3_000);
    return await metaQuota(secret, { fetch: (input, init) => fetch(input, { ...init, signal }) });
  } catch {
    return null;
  }
}

/** Akun publikasi: the workspace's Instagram, Facebook Page and TikTok accounts (workspace admins). */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  const metaToken = process.env.SOCIAL_META_TOKEN === "1";
  const prefs = await workspacePrefs(workspace.id);
  return {
    accounts: await listSocialAccounts(workspace.id),
    // Posts held while an account's session had ended, per account (retried together).
    held: await heldCounts(workspace.id),
    enabled: secretsConfigured(),
    tiktokEnabled: tiktokEnabled(),
    tiktokWindow: tiktokWindowEnabled(),
    instagramWindow: instagramWindowEnabled(),
    primaryActionAfterRender: prefs.primaryActionAfterRender,
    afterPublish: prefs.afterPublish,
    metaToken,
    // Not awaited: Meta takes half a second or more, and the page must not wait for it.
    metaQuota: metaToken && secretsConfigured() ? tokenQuota(workspace.id) : null,
  };
};
