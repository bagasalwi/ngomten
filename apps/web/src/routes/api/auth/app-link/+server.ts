import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { accountById } from "$lib/server/auth";
import { clientAddress, LIMITS, rateLimited } from "$lib/server/rate-limit";
import { completeSignIn } from "$lib/server/sign-in";
import { redeemAppLink } from "$lib/server/app-link";

/**
 * POST { code } — the Android app signs in with a code from Masuk di aplikasi (scanned QR). The
 * code stands for the web session that made it, so no password or second step: the app gets its
 * own session, the sign-in is recorded ("Kode QR aplikasi") and a new device is announced.
 */
export const POST: RequestHandler = async ({ request, cookies, url, getClientAddress }) => {
  const address = clientAddress(request, getClientAddress);
  if (rateLimited(`app-link:${address}`, LIMITS.passwordLink)) return json({ success: false, error: "Terlalu banyak percobaan. Coba lagi nanti." }, { status: 429, headers: { "Retry-After": "900" } });
  const body = await request.json().catch(() => null);
  const code = typeof body?.code === "string" ? body.code.slice(0, 100) : "";
  const link = code ? redeemAppLink(code) : null;
  if (!link) return json({ success: false, expired: true, error: "Kode sudah dipakai atau kedaluwarsa. Buat kode baru di web." }, { status: 401 });
  const user = await accountById(link.userId);
  // A password change since the code was made (session_version moved on) cancels it.
  if (!user || (user.sessionVersion ?? 1) !== link.sessionVersion) return json({ success: false, expired: true, error: "Kode tidak berlaku lagi. Buat kode baru di web." }, { status: 401 });
  const next = await completeSignIn({ cookies, request, url, getClientAddress }, user, "app_qr");
  return json({ success: true, next, user: { id: user.id, username: user.username, name: user.name, role: user.role } });
};
