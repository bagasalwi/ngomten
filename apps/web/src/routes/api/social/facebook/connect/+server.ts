import { json } from "@sveltejs/kit";
import { eq } from "drizzle-orm";
import { db, schema } from "@ngomten/database";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { clientAddress, LIMITS, rateLimited } from "$lib/server/rate-limit";
import { requireSecrets } from "$lib/server/social-logins";
import { SOCIAL_ACCOUNT_PUBLIC_FIELDS } from "$lib/server/social-accounts";
import { activateFacebookPage, MetaConnectError } from "$lib/server/meta-connect";

/** Aktifkan: the Facebook Page of the Instagram account connected with a Meta token, from its stored token. */
export const POST: RequestHandler = async ({ locals, request, url, getClientAddress }) => {
  if (process.env.SOCIAL_META_TOKEN !== "1") return json({ error: "Not found" }, { status: 404 });
  const { workspace, user } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  requireSecrets();
  if (rateLimited(`ig-token:${user.id}:${clientAddress(request, getClientAddress)}`, LIMITS.metaToken)) {
    return json({ message: "Terlalu banyak percobaan. Tunggu 10 menit." }, { status: 429 });
  }
  try {
    const { id } = await activateFacebookPage(workspace.id);
    const [account] = await db.select(SOCIAL_ACCOUNT_PUBLIC_FIELDS).from(schema.socialAccounts).where(eq(schema.socialAccounts.id, id)).limit(1);
    return json({ state: "connected", account });
  } catch (err) {
    if (err instanceof MetaConnectError) return json({ message: err.message }, { status: 400 });
    throw err;
  }
};
