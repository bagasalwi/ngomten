import { error, type RequestHandler } from "@sveltejs/kit";
import { CUSTOM_FONT_TYPES, customFontKeyOfPath } from "@mokusocial/template-engine";
import { getStorageProvider } from "@mokusocial/storage";
import { storageResponse } from "$lib/server/storage-response";

/**
 * Font sendiri (0048): a workspace's uploaded font file, with CORS, for the editor previews
 * (sandboxed srcdoc frames have an opaque origin) and the browser renderer. The name carries the
 * file's digest, so it may be cached for a year. Public like every other font and media file.
 */
export const GET: RequestHandler = async ({ url, request }) => {
  const key = customFontKeyOfPath(url.pathname);
  const storage = getStorageProvider();
  if (!key || !(await storage.exists(key))) throw error(404, "Not found");
  const type = CUSTOM_FONT_TYPES[key.split(".").pop() as keyof typeof CUSTOM_FONT_TYPES];
  return storageResponse(storage, key, type, request.headers.get("range"), { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=31536000, immutable" });
};
