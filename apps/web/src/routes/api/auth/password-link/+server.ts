import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { accountById } from "$lib/server/auth";
import { isSameOrigin } from "$lib/server/users";
import { clientAddress, LIMITS, rateLimited } from "$lib/server/rate-limit";
import { findAuthToken, markAuthTokenUsed } from "$lib/server/auth-tokens";
import { auditAccount, passwordProblems, setOwnPassword } from "$lib/server/account";
import { beginSignIn } from "$lib/server/sign-in";

/**
 * A password from an email link: "reset" (Lupa password) or "invite" (a new member's first
 * password). Every other session of the account ends. A new member is signed in straight away;
 * after a reset the person signs in again (with their code when two-step verification is on).
 */
export const POST: RequestHandler = async ({ request, cookies, url, getClientAddress }) => {
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  if (rateLimited(`password-link:${clientAddress(request, getClientAddress)}`, LIMITS.passwordLink)) {
    return json({ success: false, error: "Terlalu banyak percobaan. Tunggu 15 menit lalu coba lagi." }, { status: 429 });
  }
  const body = await request.json().catch(() => null);
  const token = typeof body?.token === "string" ? body.token : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const confirmPassword = typeof body?.confirmPassword === "string" ? body.confirmPassword : "";
  const link = await findAuthToken(token);
  if (!link) return json({ success: false, expired: true, error: "Link ini sudah dipakai atau kedaluwarsa. Minta link baru." }, { status: 410 });
  const errors = passwordProblems(password, confirmPassword);
  if (Object.keys(errors).length) return json({ success: false, errors }, { status: 400 });
  const account = await accountById(link.userId);
  if (!account) return json({ success: false, expired: true, error: "Akun ini sudah tidak ada." }, { status: 410 });
  await markAuthTokenUsed(link.id);
  const updated = await setOwnPassword(account, password);
  await auditAccount(link.purpose === "invite" ? "account.invite_password_set" : "account.password_reset_by_link", link.userId, link.userId);
  if (link.purpose !== "invite") return json({ success: true, signedIn: false, username: link.username });
  const started = await beginSignIn({ cookies, request, url, getClientAddress }, updated, "link");
  return json({ success: true, signedIn: !started.twoFactor, twoFactor: started.twoFactor, username: link.username });
};
