import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { sessionIssuedAt, SESSION_COOKIE_NAME } from "$lib/server/auth";
import { twoFactorSetupRequired } from "$lib/server/two-factor";

/**
 * Amankan akun: what an account must do before anything else opens (hooks send it here):
 * choose its own password after a temporary one, and/or turn on two-step verification when the
 * App Admin rule asks for it.
 */
export const load: PageServerLoad = async ({ locals, cookies }) => {
  const user = locals.user;
  if (!user) throw redirect(303, "/login");
  const needTwoFactor = await twoFactorSetupRequired(user);
  if (!user.mustChangePassword && !needTwoFactor) throw redirect(303, "/dashboard");
  const issued = sessionIssuedAt(cookies.get(SESSION_COOKIE_NAME));
  return {
    username: user.username,
    name: user.name,
    mustChangePassword: Boolean(user.mustChangePassword),
    needTwoFactor,
    // Within 30 minutes of signing in with the temporary password it is not asked again.
    askCurrentPassword: !(issued && Date.now() - issued < 30 * 60_000),
  };
};
