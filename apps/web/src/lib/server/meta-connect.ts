import { cleanMetaToken, decryptSecret, FACEBOOK_SCOPE, inspectMetaToken, inspectPageToken, isMetaSecret, jsonObject, metaGraphVersion, type MetaDeps, type MetaSecret } from "@ngomten/publishing";
import { dropFacebookPage } from "./facebook-page";
import { accountRow, connectionOf, saveConnectedAccount } from "./social-accounts";

/**
 * Connecting the workspace's Instagram account with a Meta token (Akun publikasi → Token Meta).
 * The pasted user token is used only here, to find the Pages it reaches; what is stored is the
 * chosen Page's own token (encrypted). Neither ever goes back to a browser. Targets held for the
 * account are not retried here: they wait for "Coba lagi semua". When the token may also post to
 * the Page itself (pages_manage_posts), the Page becomes the workspace's Facebook account.
 */
export class MetaConnectError extends Error {}

const DAY_MS = 86_400_000;
const isShortLived = (expiresAt: Date | null, now: Date) => Boolean(expiresAt && expiresAt.getTime() - now.getTime() < DAY_MS);

export const META_NO_ACCOUNT = "Token ini tidak terhubung ke Halaman Facebook mana pun yang punya akun Instagram profesional. Hubungkan akun Instagram ke sebuah Halaman, lalu buat token dengan izin di bawah.";

type AccountRef = { id: string; status: string; externalAccountId: string };
type ConnectDeps = MetaDeps & {
  save?: typeof saveConnectedAccount;
  accountRow?: (workspaceId: string, platform: "instagram" | "facebook") => Promise<any>;
  /** Lets the old Page go (dropFacebookPage). */
  disconnect?: (id: string, workspaceId: string) => Promise<unknown>;
};
type PageAccess = Awaited<ReturnType<typeof inspectPageToken>>;

/** What happened to the Page: connected, no permission for it (or not known), or turned off by an admin before. */
export type FacebookLink = "connected" | "missing" | "off";

const savePage = (workspaceId: string, pageName: string, secret: MetaSecret, expiresAt: Date | null, deps: ConnectDeps) =>
  (deps.save ?? saveConnectedAccount)(workspaceId, "facebook", { username: pageName, fullName: pageName, userId: secret.pageId }, secret, {
    metadata: { connection: "meta_token", pageName }, credentialExpiresAt: expiresAt,
  });

/** After Instagram was connected: its Page too, when the token may post there. Never undoes the Instagram connection. */
async function linkPage(workspaceId: string, pageName: string, secret: MetaSecret, page: PageAccess, expiresAt: Date | null, deps: ConnectDeps): Promise<FacebookLink> {
  try {
    const existing = (await (deps.accountRow ?? accountRow)(workspaceId, "facebook")) as AccountRef | null;
    const samePage = existing?.externalAccountId === secret.pageId;
    if (existing?.status === "disconnected" && samePage) return "off";
    if (!page?.allows(FACEBOOK_SCOPE, secret.pageId)) {
      // The workspace moved to another Instagram account: posts must not keep going to its old Page.
      if (existing && existing.status !== "disconnected" && !samePage) await (deps.disconnect ?? dropFacebookPage)(existing.id, workspaceId);
      return "missing";
    }
    await savePage(workspaceId, pageName, secret, expiresAt, deps);
    return "connected";
  } catch (error) {
    console.warn("[Social] Facebook Page not connected:", error instanceof Error ? error.name : "Error");
    return "missing";
  }
}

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
    /** The same token may post to the Facebook Page. */
    facebookReady: report.scopes.includes(FACEBOOK_SCOPE),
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
  const page = await inspectPageToken(choice.pageAccessToken, deps);
  const now = (deps.now ?? (() => new Date()))();
  const expiresAt = page ? page.expiresAt : isShortLived(report.expiresAt, now) ? report.expiresAt : null;
  const secret: MetaSecret = {
    method: "meta_token", pageAccessToken: choice.pageAccessToken, pageId: choice.pageId, igUserId: choice.igUserId,
    graphVersion: metaGraphVersion(deps.env ?? process.env),
  };
  const save = deps.save ?? saveConnectedAccount;
  const id = await save(workspaceId, "instagram", { username: choice.username, fullName: choice.pageName, userId: choice.igUserId }, secret, {
    metadata: { connection: "meta_token", pageName: choice.pageName },
    credentialExpiresAt: expiresAt,
  });
  const facebook = await linkPage(workspaceId, choice.pageName || choice.username, secret, page, expiresAt, deps);
  return { id, username: choice.username, expiresAt: expiresAt ? expiresAt.toISOString() : null, facebook };
}

/**
 * Akun publikasi → Facebook → Aktifkan: the Page of the Instagram account already connected with a
 * token, from the token stored for it (nothing to paste). Also turns a disconnected Page on again.
 */
export async function activateFacebookPage(workspaceId: string, deps: ConnectDeps = {}): Promise<{ id: string; pageName: string }> {
  const row = await (deps.accountRow ?? accountRow)(workspaceId, "instagram");
  let secret: unknown = null;
  if (row?.secretData && row.status !== "disconnected" && connectionOf(row.metadata) === "meta_token") {
    try { secret = decryptSecret(row.secretData, deps.env ?? process.env); } catch { /* said below */ }
  }
  if (!isMetaSecret(secret)) throw new MetaConnectError("Hubungkan Instagram dengan token Meta dulu; Halaman Facebook-nya ikut dari token itu.");
  const page = await inspectPageToken(secret.pageAccessToken, deps);
  if (!page) throw new MetaConnectError("Token yang tersimpan tidak bisa diperiksa ke Meta. Coba lagi, atau hubungkan ulang Instagram dengan token baru.");
  if (!page.allows(FACEBOOK_SCOPE, secret.pageId)) {
    throw new MetaConnectError(`Token yang tersimpan belum punya izin ${FACEBOOK_SCOPE}. Hubungkan ulang Instagram dengan token baru yang izin itu dicentang.`);
  }
  const pageName = String(jsonObject(row.metadata).pageName || row.displayName || row.username || "Halaman Facebook");
  return { id: await savePage(workspaceId, pageName, secret, page.expiresAt, deps), pageName };
}
