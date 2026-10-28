import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { validateCredentials, createSessionToken, isHttpsRequest, SESSION_COOKIE_NAME } from "$lib/server/auth";
import { clientAddress, loginSucceeded, loginThrottled } from "$lib/server/rate-limit";

export const load: PageServerLoad = async ({ locals, url }) => {
  if ((locals as any).user) {
    throw redirect(303, "/");
  }
  return {
    redirectTo: url.searchParams.get("redirect") || "/",
  };
};

export const actions: Actions = {
  default: async ({ request, cookies, url, getClientAddress }) => {
    const formData = await request.formData();
    const username = formData.get("username")?.toString() || "";
    const password = formData.get("password")?.toString() || "";
    const redirectTo = url.searchParams.get("redirect") || "/";

    if (!username || !password) {
      return fail(400, {
        username,
        error: "Username dan password wajib diisi",
      });
    }

    const throttled = loginThrottled(username, clientAddress(request, getClientAddress));
    if (throttled) return fail(429, { username, error: throttled });

    const user = await validateCredentials(username, password);
    if (!user) {
      return fail(401, {
        username,
        error: "Username atau password salah. Silakan periksa kembali.",
      });
    }

    loginSucceeded(username);

    const token = createSessionToken(user, 7);
    cookies.set(SESSION_COOKIE_NAME, token, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: isHttpsRequest(request, url),
      maxAge: 60 * 60 * 24 * 7,
    });

    // Same-site paths only: "//host" and "/\host" would leave the app.
    throw redirect(303, /^\/(?![/\\])/.test(redirectTo) ? redirectTo : "/");
  },
};
