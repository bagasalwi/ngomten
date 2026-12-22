import { json } from "@sveltejs/kit";
import { and, eq, ne } from "drizzle-orm";
import { db, schema } from "@ngomten/database";
import { MetaGraphError, MetaNetworkError } from "@ngomten/publishing";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { clientAddress, LIMITS, rateLimited } from "$lib/server/rate-limit";
import { requireSecrets } from "$lib/server/social-logins";
import { SOCIAL_ACCOUNT_PUBLIC_FIELDS } from "$lib/server/social-accounts";
import { connectMetaAccount, lookupMetaToken, MetaConnectError } from "$lib/server/meta-connect";

/**
 * Instagram through Meta's official API: { token } lists the Instagram accounts the token reaches;
 * { token, igUserId } connects one, and its Facebook Page when the token may post there (`facebook`:
 * the state, and the Page's account if there is one). Answers never contain a token. Off unless SOCIAL_META_TOKEN=1.
 */
export const POST: RequestHandler = async ({ locals, request, url, getClientAddress }) => {
  if (process.env.SOCIAL_META_TOKEN !== "1") return json({ error: "Not found" }, { status: 404 });
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  requireSecrets();
  if (rateLimited(`ig-token:${user.id}:${clientAddress(request, getClientAddress)}`, LIMITS.metaToken)) {
    return json({ message: "Terlalu banyak percobaan. Tunggu 10 menit." }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const token = typeof body?.token === "string" ? body.token : "";
  const igUserId = typeof body?.igUserId === "string" ? body.igUserId.trim() : "";
  if (!token.trim() || token.length > 4000) return json({ message: "Tempel token Meta dulu." }, { status: 400 });
  if (igUserId && !/^\d{1,40}$/.test(igUserId)) return json({ message: "Pilih akun Instagram dari daftar." }, { status: 400 });
  try {
    if (!igUserId) return json(await lookupMetaToken(token));
    const connected = await connectMetaAccount(workspace.id, token, igUserId);
    const [account] = await db.select(SOCIAL_ACCOUNT_PUBLIC_FIELDS).from(schema.socialAccounts).where(eq(schema.socialAccounts.id, connected.id)).limit(1);
    // The Page as it is now: just connected, left as it was, or let go with the old account.
    const [page] = await db.select(SOCIAL_ACCOUNT_PUBLIC_FIELDS).from(schema.socialAccounts)
      .where(and(eq(schema.socialAccounts.workspaceId, workspace.id), eq(schema.socialAccounts.platform, "facebook"), ne(schema.socialAccounts.status, "disconnected"))).limit(1);
    return json({ state: "connected", account, facebook: { state: connected.facebook, account: page ?? null } });
  } catch (err) {
    if (err instanceof MetaConnectError) return json({ message: err.message }, { status: 400 });
    if (err instanceof MetaGraphError) {
      const message = err.code === 190 ? "Token tidak valid atau sudah kedaluwarsa." : `Meta menolak token ini: ${err.userMessage || err.message}`;
      return json({ message }, { status: 400 });
    }
    if (err instanceof MetaNetworkError) return json({ message: "Meta tidak bisa dihubungi. Coba lagi." }, { status: 503 });
    throw err;
  }
};
