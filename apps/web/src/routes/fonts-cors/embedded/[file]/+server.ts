import { error, type RequestHandler } from "@sveltejs/kit";
import { embeddedFontFile } from "@mokusocial/template-engine";

/**
 * The fonts editorial documents embed (Lilita One, Barlow Condensed, Inter) as files with CORS, for
 * the editor previews (linkEmbeddedFonts): sandboxed srcdoc frames have an opaque origin. The bytes
 * are the embedded ones and the names carry a content hash, so they may be cached for a year.
 */
export const GET: RequestHandler = async ({ params }) => {
  const file = embeddedFontFile(params.file ?? "");
  if (!file) throw error(404, "Not found");
  return new Response(Buffer.from(file.base64, "base64"), {
    headers: {
      "Content-Type": file.type,
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
};
