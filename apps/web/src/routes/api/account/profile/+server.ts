import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { auditAccount, updateOwnProfile } from "$lib/server/account";

/** Akun → Profil: name, and email (with the current password). */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const user = locals.user;
  if (!user || locals.apiToken) return json({ error: "Unauthorized" }, { status: 401 });
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const result = await updateOwnProfile(user, {
    name: typeof body?.name === "string" ? body.name : "",
    email: typeof body?.email === "string" ? body.email : "",
    currentPassword: typeof body?.currentPassword === "string" ? body.currentPassword : "",
  });
  if ("errors" in result) return json({ success: false, errors: result.errors }, { status: 400 });
  if (result.user.email !== user.email) await auditAccount("account.email_changed", user.id, user.id, { from: user.email, to: result.user.email });
  return json({ success: true, name: result.user.name, email: result.user.email });
};
