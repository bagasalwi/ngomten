import type { PageServerLoad } from "./$types";
import QRCode from "qrcode";
import { requireWorkspace } from "$lib/server/workspace";
import { listAndroidDownloads } from "$lib/server/android-downloads";

/** Aplikasi Android: the APKs on this server, for every signed-in member, and a QR code to this page. */
export const load: PageServerLoad = async ({ locals, url }) => {
  requireWorkspace(locals);
  const pageUrl = `${url.origin}/aplikasi`;
  return {
    downloads: await listAndroidDownloads(),
    pageUrl,
    // Scanned with the phone's camera: the same page there (sign in), then Download APK.
    qrDataUrl: await QRCode.toDataURL(pageUrl, { margin: 1, width: 288, errorCorrectionLevel: "M", color: { dark: "#1a1a1a", light: "#ffffff" } }),
  };
};
