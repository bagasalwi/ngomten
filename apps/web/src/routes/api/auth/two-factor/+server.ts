import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { accountById } from "$lib/server/auth";
import { clientAddress, twoFactorThrottled } from "$lib/server/rate-limit";
import { clearPendingSignIn, completeSignIn, pendingSignIn } from "$lib/server/sign-in";
import { verifyTwoFactorCode } from "$lib/server/two-factor";
import { auditAccount } from "$lib/server/account";

/** The second step of signing in: a code from the authenticator app, or a recovery code. */
export const POST: RequestHandler = async ({ request, cookies, url, getClientAddress }) => {
  const pending = pendingSignIn(cookies);
  if (!pending) return json({ success: false, expired: true, error: "Waktu memasukkan kode habis. Masuk lagi dengan password." }, { status: 401 });
  const body = await request.json().catch(() => null);
  const code = typeof body?.code === "string" ? body.code.slice(0, 40) : "";
  if (!code.trim()) return json({ success: false, error: "Isi kode dari aplikasi autentikator." }, { status: 400 });
  const throttled = twoFactorThrottled(pending.userId, clientAddress(request, getClientAddress));
  if (throttled) {
    clearPendingSignIn({ cookies, request, url });
    return json({ success: false, expired: true, error: throttled }, { status: 429, headers: { "Retry-After": "900" } });
  }
  const user = await accountById(pending.userId);
  // A password change since the first step (session_version moved on) cancels the sign-in.
  if (!user || (user.sessionVersion ?? 1) !== pending.sessionVersion) {
    clearPendingSignIn({ cookies, request, url });
    return json({ success: false, expired: true, error: "Masuk lagi dengan password." }, { status: 401 });
  }
  const method = await verifyTwoFactorCode(user.id, code);
  if (!method) return json({ success: false, error: "Kode tidak cocok. Coba kode yang sedang tampil, atau pakai kode pemulihan." }, { status: 401 });
  if (method === "recovery") await auditAccount("account.recovery_code_used", user.id, user.id);
  const next = await completeSignIn({ cookies, request, url, getClientAddress }, user, method);
  return json({ success: true, next, recovery: method === "recovery" });
};
