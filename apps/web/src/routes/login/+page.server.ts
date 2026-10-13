import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { validateCredentials, createSessionToken, SESSION_COOKIE_NAME } from "$lib/server/auth";

export const load: PageServerLoad = async ({ locals, url }) => {
  if ((locals as any).user) {
    throw redirect(303, "/");
  }
  return {
    redirectTo: url.searchParams.get("redirect") || "/",
  };
};

export const actions: Actions = {
  default: async ({ request, cookies, url }) => {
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

    const user = await validateCredentials(username, password);
    if (!user) {
      return fail(401, {
        username,
        error: "Username atau password salah. Silakan periksa kembali.",
      });
    }

    const token = createSessionToken(user, 7);
    cookies.set(SESSION_COOKIE_NAME, token, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 7,
    });

    // Same-site paths only: "//host" and "/\host" would leave the app.
    throw redirect(303, /^\/(?![/\\])/.test(redirectTo) ? redirectTo : "/");
  },
};
