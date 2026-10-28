import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { recycleContent } from "$lib/server/content-recycle";

/** Daur ulang: a new draft copied from this content (see content-recycle.ts). */
export const POST: RequestHandler = async ({ params, locals }) => {
  const { workspace } = requireWorkspace(locals);
  await contentInWorkspace(params.id, workspace.id);
  const user = (locals as any).user;
  if (!user?.id) throw error(401, "Unauthorized");
  try {
    return json(await recycleContent(params.id, workspace.id, user.id), { status: 201 });
  } catch (err) {
    console.error("[recycle]", err);
    return json({ error: "Konten belum bisa didaur ulang. Coba lagi." }, { status: 500 });
  }
};
