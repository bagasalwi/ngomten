import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { bioThumbnail } from "$lib/server/link-bio";

/** The picture of a post on a public link-in-bio page (only posts that page lists). */
export const GET: RequestHandler = async ({ params }) => {
  const buffer = await bioThumbnail(params.slug, params.postId);
  if (!buffer) throw error(404, "Not found");
  return new Response(new Uint8Array(buffer), { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" } });
};
