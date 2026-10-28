import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { validateCredentials, createSessionToken, isHttpsRequest, SESSION_COOKIE_NAME } from "$lib/server/auth";
import { clientAddress, loginSucceeded, loginThrottled } from "$lib/server/rate-limit";

export const POST: RequestHandler = async ({ request, cookies, url, getClientAddress }) => {
  try {
    const body = await request.json().catch(() => null);
    const username = typeof body?.username === "string" ? body.username : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (!username || !password) {
      return json({ success: false, error: "Username dan password wajib diisi" }, { status: 400 });
    }

    const throttled = loginThrottled(username, clientAddress(request, getClientAddress));
    if (throttled) return json({ success: false, error: throttled }, { status: 429, headers: { "Retry-After": "900" } });

    const user = await validateCredentials(username, password);
    if (!user) {
      return json({ success: false, error: "Username atau password salah" }, { status: 401 });
    }
    loginSucceeded(username);

    const token = createSessionToken(user, 7);

    cookies.set(SESSION_COOKIE_NAME, token, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: isHttpsRequest(request, url),
      maxAge: 60 * 60 * 24 * 7, // 7 days
    });

    return json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
      },
    });
  } catch (err) {
    // The detail stays in the server log; the visitor gets a plain message.
    console.error("Login failed:", err);
    return json({ success: false, error: "Terjadi kesalahan saat masuk. Coba lagi sebentar lagi." }, { status: 500 });
  }
};
