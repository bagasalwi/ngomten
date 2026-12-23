import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { restoreTargets } from "$lib/server/social-posts";

/** Urungkan after Batalkan: POST { targetIds }, as `restorable` gave them. Nothing is sent by it. */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const { targetIds } = await request.json().catch(() => ({}));
  if (!Array.isArray(targetIds)) return json({ error: "targetIds harus berupa daftar." }, { status: 400 });
  return json({ restored: await restoreTargets(workspace.id, targetIds.filter((id) => typeof id === "string").slice(0, 2000)) });
};
