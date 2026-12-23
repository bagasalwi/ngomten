import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { contentInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { setDownloadNote } from "$lib/server/content-downloads";

/** A download's note ("diposting manual ke IG akun X"): PATCH { note } (empty or null clears it). */
export const PATCH: RequestHandler = async ({ params, locals, request }) => {
  const content = await contentInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const body = await request.json().catch(() => ({}));
  if (!body || typeof body !== "object" || !("note" in body) || (body.note !== null && typeof body.note !== "string")) throw error(400, "Kirim { note } berupa teks atau null.");
  if (!(await setDownloadNote(content.id, params.downloadId, body.note))) throw error(404, "Download tidak ditemukan.");
  return json({ ok: true });
};
