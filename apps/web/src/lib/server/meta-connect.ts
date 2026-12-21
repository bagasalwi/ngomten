import { cleanMetaToken, inspectMetaToken, metaGraphVersion, metaTokenExpiry, type MetaDeps, type MetaSecret } from "@ngomten/publishing";
import { saveConnectedAccount } from "./social-accounts";

/**
 * Connecting the workspace's Instagram account with a Meta token (Akun publikasi → Token Meta).
 * The pasted user token is used only here, to find the Pages it reaches; what is stored is the
 * chosen Page's own token (encrypted). Neither ever goes back to a browser. Targets held for the
 * account are not retried here: they wait for "Coba lagi semua".
 */
export class MetaConnectError extends Error {}

export const META_NO_ACCOUNT = "Token ini tidak terhubung ke Halaman Facebook mana pun yang punya akun Instagram profesional. Hubungkan akun Instagram ke sebuah Halaman, lalu buat token dengan izin di bawah.";

type ConnectDeps = MetaDeps & { save?: typeof saveConnectedAccount };

export async function lookupMetaToken(raw: string, deps: MetaDeps = {}) {
  const token = cleanMetaToken(raw);
  if (!token) throw new MetaConnectError("Tempel token Meta dulu.");
  const report = await inspectMetaToken(token, deps);
  return {
    accounts: report.accounts.map((account) => ({ igUserId: account.igUserId, username: account.username, pageName: account.pageName })),
    missingScopes: report.missingScopes,
    expiresAt: report.expiresAt ? report.expiresAt.toISOString() : null,
    problem: report.accounts.length ? null : META_NO_ACCOUNT,
  };
}

export async function connectMetaAccount(workspaceId: string, raw: string, igUserId: string, deps: ConnectDeps = {}) {
  const token = cleanMetaToken(raw);
  if (!token) throw new MetaConnectError("Tempel token Meta dulu.");
  const report = await inspectMetaToken(token, deps);
  const choice = report.accounts.find((account) => account.igUserId === igUserId);
  if (!choice) throw new MetaConnectError("Akun Instagram itu tidak ada di token ini.");
  const expiresAt = await metaTokenExpiry(choice.pageAccessToken, deps);
  const secret: MetaSecret = {
    method: "meta_token", pageAccessToken: choice.pageAccessToken, pageId: choice.pageId, igUserId: choice.igUserId,
    graphVersion: metaGraphVersion(deps.env ?? process.env),
  };
  const save = deps.save ?? saveConnectedAccount;
  const id = await save(workspaceId, "instagram", { username: choice.username, fullName: choice.pageName, userId: choice.igUserId }, secret, {
    metadata: { connection: "meta_token", pageName: choice.pageName },
    credentialExpiresAt: expiresAt,
  });
  return { id, username: choice.username, expiresAt: expiresAt ? expiresAt.toISOString() : null };
}
