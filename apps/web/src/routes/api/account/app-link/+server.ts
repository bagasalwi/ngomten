import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import QRCode from "qrcode";
import { isSameOrigin } from "$lib/server/users";
import { appLinkUrl, createAppLink } from "$lib/server/app-link";

/**
 * POST — Masuk di aplikasi: a one-time code (two minutes) for the Android app, as a QR code and as
 * the ngomten://masuk link it holds. Only a person signed in on the web (not an API token).
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const user = locals.user;
  if (!user?.id || locals.apiToken) return json({ error: "Unauthorized" }, { status: 401 });
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const { code, expiresAt } = createAppLink(user);
  const link = appLinkUrl(url.origin, code);
  const qrDataUrl = await QRCode.toDataURL(link, { margin: 1, width: 320, errorCorrectionLevel: "M", color: { dark: "#1a1a1a", light: "#ffffff" } });
  return json({ link, qrDataUrl, expiresAt: new Date(expiresAt).toISOString() }, { headers: { "Cache-Control": "no-store" } });
};
