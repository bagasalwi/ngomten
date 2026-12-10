import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireAppAdmin } from "$lib/server/workspace";
import { getAuthSecuritySettings, saveAuthSecuritySettings } from "$lib/server/two-factor";
import { auditAccount } from "$lib/server/account";

/** App Admin: Akun & keamanan settings ({ requireTwoFactorForAdmins }). */
export const GET: RequestHandler = async ({ locals }) => {
  requireAppAdmin(locals);
  return json(await getAuthSecuritySettings(0));
};

export const PUT: RequestHandler = async ({ locals, request, url }) => {
  const user = requireAppAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.requireTwoFactorForAdmins !== "boolean") return json({ error: "requireTwoFactorForAdmins must be true or false" }, { status: 400 });
  const saved = await saveAuthSecuritySettings({ requireTwoFactorForAdmins: body.requireTwoFactorForAdmins });
  await auditAccount("settings.require_two_factor_for_admins", user.id, user.id, saved as unknown as Record<string, unknown>);
  return json(saved);
};
