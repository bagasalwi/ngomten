import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { accountById, validateCredentials } from "$lib/server/auth";
import { clientAddress, loginSucceeded, loginThrottled, twoFactorThrottled } from "$lib/server/rate-limit";
import { beginSignIn, clearPendingSignIn, completeSignIn, pendingSignIn } from "$lib/server/sign-in";
import { verifyTwoFactorCode } from "$lib/server/two-factor";
import { auditAccount } from "$lib/server/account";

/** Same-site paths only: "//host" and "/\host" would leave the app. */
const safeRedirect = (value: string | null) => (value && /^\/(?![/\\])/.test(value) ? value : "/");

export const load: PageServerLoad = async ({ locals, url }) => {
  if ((locals as any).user) {
    throw redirect(303, "/");
  }
  return {
    redirectTo: safeRedirect(url.searchParams.get("redirect")),
    /** Back from a password link (reset): "Password baru tersimpan". */
    reset: url.searchParams.get("reset") === "1",
  };
};

/** The same steps as POST /api/auth/login and /api/auth/two-factor, for browsers without JavaScript. */
export const actions: Actions = {
  default: async ({ request, cookies, url, getClientAddress }) => {
    const formData = await request.formData();
    const username = formData.get("username")?.toString() || "";
    const password = formData.get("password")?.toString() || "";
    const redirectTo = safeRedirect(url.searchParams.get("redirect"));

    if (!username || !password) {
      return fail(400, { username, error: "Username dan password wajib diisi" });
    }

    const throttled = loginThrottled(username, clientAddress(request, getClientAddress));
    if (throttled) return fail(429, { username, error: throttled });

    const user = await validateCredentials(username, password);
    if (!user) {
      return fail(401, { username, error: "Username atau password salah. Silakan periksa kembali." });
    }

    loginSucceeded(username);
    const started = await beginSignIn({ cookies, request, url, getClientAddress }, user);
    if (started.twoFactor) return { username, twoFactor: true };
    throw redirect(303, started.next || redirectTo);
  },

  code: async ({ request, cookies, url, getClientAddress }) => {
    const formData = await request.formData();
    const code = formData.get("code")?.toString().slice(0, 40) || "";
    const pending = pendingSignIn(cookies);
    if (!pending) return fail(401, { error: "Waktu memasukkan kode habis. Masuk lagi dengan password." });
    const throttled = twoFactorThrottled(pending.userId, clientAddress(request, getClientAddress));
    if (throttled) {
      clearPendingSignIn({ cookies, request, url });
      return fail(429, { error: throttled });
    }
    const user = await accountById(pending.userId);
    if (!user || (user.sessionVersion ?? 1) !== pending.sessionVersion) return fail(401, { error: "Masuk lagi dengan password." });
    const method = await verifyTwoFactorCode(user.id, code);
    if (!method) return fail(401, { twoFactor: true, error: "Kode tidak cocok. Coba kode yang sedang tampil, atau pakai kode pemulihan." });
    if (method === "recovery") await auditAccount("account.recovery_code_used", user.id, user.id);
    const next = await completeSignIn({ cookies, request, url, getClientAddress }, user, method);
    throw redirect(303, next || safeRedirect(url.searchParams.get("redirect")));
  },
};
