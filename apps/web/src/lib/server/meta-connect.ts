import { cleanMetaToken, inspectMetaToken, metaGraphVersion, metaTokenExpiry, type MetaDeps, type MetaSecret } from "@ngomten/publishing";
import { saveConnectedAccount } from "./social-accounts";

/**
 * Connecting the workspace's Instagram account with a Meta token (Akun publikasi → Token Meta).
 * The pasted user token is used only here, to find the Pages it reaches; what is stored is the
 * chosen Page's own token (encrypted). Neither ever goes back to a browser. Targets held for the
 * account are not retried here: they wait for "Coba lagi semua".
 */
export class MetaConnectError extends Error {}

const DAY_MS = 86_400_000;
const isShortLived = (expiresAt: Date | null, now: Date) => Boolean(expiresAt && expiresAt.getTime() - now.getTime() < DAY_MS);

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
    /** Under a day left (Graph API Explorer gives 1-hour tokens): the Page token would end with it. */
    shortLived: isShortLived(report.expiresAt, (deps.now ?? (() => new Date()))()),
    problem: report.accounts.length ? null : META_NO_ACCOUNT,
    // Siapkan publikasi names the Page to fix, and says when the permissions could not be read.
    pagesWithoutInstagram: report.pagesWithoutInstagram,
    scopesKnown: report.scopesKnown,
  };
}

export async function connectMetaAccount(workspaceId: string, raw: string, igUserId: string, deps: ConnectDeps = {}) {
  const token = cleanMetaToken(raw);
  if (!token) throw new MetaConnectError("Tempel token Meta dulu.");
  const report = await inspectMetaToken(token, deps);
  const choice = report.accounts.find((account) => account.igUserId === igUserId);
  if (!choice) throw new MetaConnectError("Akun Instagram itu tidak ada di token ini.");
  if (report.missingScopes.includes("instagram_content_publish")) {
    throw new MetaConnectError("Token ini belum punya izin instagram_content_publish. Buat token baru dengan izin itu.");
  }
  // A Page token made from a long-lived user token does not expire; one made from a short-lived
  // token ends with it. When Meta will not say about the Page token, the user token decides.
  const pageExpiry = await metaTokenExpiry(choice.pageAccessToken, deps);
  const now = (deps.now ?? (() => new Date()))();
  const expiresAt = pageExpiry !== undefined ? pageExpiry : isShortLived(report.expiresAt, now) ? report.expiresAt : null;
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
