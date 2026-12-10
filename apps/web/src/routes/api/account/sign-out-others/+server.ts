import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { auditAccount, signOutOtherDevices } from "$lib/server/account";
import { setSessionCookie } from "$lib/server/sign-in";

/** Keluarkan perangkat lain: every other session of the account ends; this device stays signed in. */
export const POST: RequestHandler = async ({ locals, request, url, cookies, getClientAddress }) => {
  const user = locals.user;
  if (!user || locals.apiToken) return json({ error: "Unauthorized" }, { status: 401 });
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const updated = await signOutOtherDevices(user);
  setSessionCookie({ cookies, request, url, getClientAddress }, updated);
  await auditAccount("account.signed_out_others", user.id, user.id);
  return json({ success: true });
};
