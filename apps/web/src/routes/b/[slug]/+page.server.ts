import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { publicLinkBio } from "$lib/server/link-bio";

/** Public link-in-bio page of a workspace (no sign-in). 404 while the workspace has it switched off. */
export const load: PageServerLoad = async ({ params, setHeaders }) => {
  const page = await publicLinkBio(params.slug);
  if (!page) throw error(404, "Halaman tidak ditemukan");
  setHeaders({ "cache-control": "public, max-age=60" });
  return page;
};
