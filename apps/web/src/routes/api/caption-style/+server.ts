import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { clearCaptionStyle, loadCaptionStyle, saveCaptionStyle } from "$lib/server/caption-style";

/** The workspace's remembered caption style ("Ingat gaya ini"): { style } or { style: null }. */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  return json({ style: await loadCaptionStyle(workspace.id) });
};

/** PUT { tones, length, notes } — any member: it only fills the caption form's starting values. */
export const PUT: RequestHandler = async ({ locals, request, url }) => {
  const { user, workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Gaya caption tidak valid." }, { status: 400 });
  try {
    return json({ style: await saveCaptionStyle(workspace.id, body, user.id) });
  } catch (error) {
    console.error("[caption-style] save failed:", error instanceof Error ? error.message : error);
    return json({ error: "Gaya caption gagal disimpan. Coba lagi." }, { status: 500 });
  }
};

/** "Lupakan": the form starts from the caption profile again. */
export const DELETE: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  try {
    await clearCaptionStyle(workspace.id);
    return json({ style: null });
  } catch (error) {
    console.error("[caption-style] clear failed:", error instanceof Error ? error.message : error);
    return json({ error: "Gaya caption gagal dihapus. Coba lagi." }, { status: 500 });
  }
};
