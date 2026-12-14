import type { RequestHandler } from "./$types";
import { previewKit } from "$lib/server/app-preview-kit";

/** GET — the preview kit for the app's native editor; ?v=<version> is cached for a year. */
export const GET: RequestHandler = async ({ url, request }) => {
  const { code, version } = await previewKit();
  const etag = `"${version}"`;
  const immutable = url.searchParams.get("v") === version;
  const headers = { "Content-Type": "text/javascript; charset=utf-8", ETag: etag, "Cache-Control": immutable ? "private, max-age=31536000, immutable" : "private, no-cache" };
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(code, { headers });
};
