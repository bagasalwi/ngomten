import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { validateCredentials, createSessionToken, SESSION_COOKIE_NAME } from "$lib/server/auth";

export const POST: RequestHandler = async ({ request, cookies }) => {
  try {
    const body = await request.json();
    const { username, password } = body;

    if (!username || !password) {
      return json({ success: false, error: "Username dan password wajib diisi" }, { status: 400 });
    }

    const user = await validateCredentials(username, password);
    if (!user) {
      return json({ success: false, error: "Username atau password salah" }, { status: 401 });
    }

    const token = createSessionToken(user, 7);

    cookies.set(SESSION_COOKIE_NAME, token, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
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
  } catch (err: any) {
    return json({ success: false, error: err.message || "Terjadi kesalahan saat login" }, { status: 500 });
  }
};
