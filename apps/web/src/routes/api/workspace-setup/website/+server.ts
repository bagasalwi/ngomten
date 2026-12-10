import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getStorageProvider } from "@ngomten/storage";
import { PublicUrlError } from "@ngomten/shared/src/public-fetch";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { fetchLogoFile, fetchWebsiteBrand, websiteUrl } from "$lib/server/website-brand";

/**
 * "Isi dari website" (Siapkan workspace): { url } → the site's name, theme colour, social accounts
 * and its logo, stored like an uploaded branding image (branding/<workspace>/website-logo_…).
 * Nothing is written to the brand here: the wizard shows what was found and saves it with the rest.
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const site = websiteUrl(body?.url);
  if (!site) return json({ error: "Tulis alamat website, misalnya namamedia.com." }, { status: 400 });
  let found;
  try {
    found = await fetchWebsiteBrand(site);
  } catch (error) {
    const message = error instanceof PublicUrlError ? error.message
      : error instanceof Error && /timeout|abort/i.test(error.name + error.message) ? "Website terlalu lama menjawab. Coba lagi nanti."
      : error instanceof Error && /^Website|^Alamat|^Halaman/.test(error.message) ? error.message
      : "Website tidak bisa dibuka. Periksa alamatnya.";
    return json({ error: message }, { status: 422 });
  }
  // The first candidate that is a usable image becomes the logo (one file stored, not every try).
  let logoUrl = "";
  for (const candidate of found.logoCandidates) {
    const file = await fetchLogoFile(candidate);
    if (!file) continue;
    const folder = workspace.id.replace(/[^a-zA-Z0-9_-]/g, "_");
    const key = `branding/${folder}/website-logo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${file.ext}`;
    const storage = getStorageProvider();
    await storage.put(key, Buffer.from(file.bytes), file.type);
    logoUrl = `/api/storage/${key}`;
    break;
  }
  return json({ name: found.name, themeColor: found.themeColor, handles: found.handles, logoUrl, website: site.hostname.replace(/^www\./, "") }, { headers: { "Cache-Control": "no-store" } });
};
