import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspace } from "$lib/server/workspace";
import { isHeldForAccount, requeueTarget, targetInWorkspace } from "$lib/server/social-posts";

/**
 * Try a failed or uncertain target again. An Instagram or Facebook target that "needs action"
 * may already be online: the client must send { confirmNotPosted: true } after the person checked
 * the profile or Page.
 */
export const POST: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const target = await targetInWorkspace(params.targetId, params.id, workspace.id);
  if (!target) return json({ error: "Target tidak ditemukan." }, { status: 404 });
  if (!["failed", "needs_action"].includes(target.status)) return json({ error: "Target ini tidak bisa dicoba ulang sekarang." }, { status: 409 });
  const body = await request.json().catch(() => ({}));
  // A target held for its account was never sent: no profile check needed.
  if (target.status === "needs_action" && target.platform !== "tiktok" && !isHeldForAccount(target) && body?.confirmNotPosted !== true) {
    return json({ error: `Pastikan dulu post ini belum tayang di ${target.platform === "facebook" ? "Halaman Facebook" : "Instagram"}.` }, { status: 409 });
  }
  await requeueTarget(target);
  return json({ success: true });
};
