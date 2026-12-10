import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { sessionIssuedAt, SESSION_COOKIE_NAME } from "$lib/server/auth";
import { isSameOrigin } from "$lib/server/users";
import { auditAccount, checkCurrentPassword, passwordProblems, setOwnPassword } from "$lib/server/account";
import { setSessionCookie } from "$lib/server/sign-in";

/**
 * A new password of the person's own choosing. Asks for the current one, except right after
 * signing in with a temporary password (Amankan akun, within 30 minutes of that sign-in).
 * Every other device is signed out; this one gets a fresh session.
 */
export const POST: RequestHandler = async ({ locals, request, url, cookies, getClientAddress }) => {
  const user = locals.user;
  if (!user || locals.apiToken) return json({ error: "Unauthorized" }, { status: 401 });
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const confirmPassword = typeof body?.confirmPassword === "string" ? body.confirmPassword : "";
  const errors = passwordProblems(password, confirmPassword);
  const issued = sessionIssuedAt(cookies.get(SESSION_COOKIE_NAME));
  const fresh = Boolean(user.mustChangePassword && issued && Date.now() - issued < 30 * 60_000);
  if (!fresh) {
    const problem = await checkCurrentPassword(user.id, currentPassword);
    if (problem) errors.currentPassword = problem;
  }
  if (!errors.password && !errors.confirmPassword && currentPassword && password === currentPassword) errors.password = "Pilih password yang berbeda dari yang sekarang.";
  if (Object.keys(errors).length) return json({ success: false, errors }, { status: 400 });
  const updated = await setOwnPassword(user, password);
  setSessionCookie({ cookies, request, url, getClientAddress }, updated);
  await auditAccount("account.password_changed", user.id, user.id, { forced: Boolean(user.mustChangePassword) });
  return json({ success: true });
};
