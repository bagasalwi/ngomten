import { error, type RequestHandler } from "@sveltejs/kit";

/**
 * The self-hosted Google font files (static/fonts/google) with CORS. Editorial previews are sandboxed
 * srcdoc frames with an opaque origin, so their font requests are cross-origin, and static files
 * carry no Access-Control-Allow-Origin. Only the versioned woff2 files: their paths include the
 * font version, so they never change in place and may be cached for a year.
 */
const FONT_FILE = /^s\/[a-z0-9]+\/v\d+\/[A-Za-z0-9_-]+\.woff2$/;

export const GET: RequestHandler = async ({ params, fetch }) => {
  const path = params.path ?? "";
  if (!FONT_FILE.test(path)) throw error(404, "Not found");
  // SvelteKit answers its own static assets in-process (no network round trip).
  const file = await fetch(`/fonts/google/${path}`);
  if (!file.ok) throw error(404, "Not found");
  return new Response(file.body, {
    headers: {
      "Content-Type": "font/woff2",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
};
