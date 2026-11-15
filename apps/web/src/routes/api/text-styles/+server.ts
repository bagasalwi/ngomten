import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { readTextStyles, writeTextStyles } from "@mokusocial/database";
import { requireWorkspace } from "$lib/server/workspace";
import { normalizeTextStyles } from "$lib/text-styles";

/** The active workspace's saved title styles (Gaya tersimpan in the Reels editor). */
export const GET: RequestHandler = async ({ locals }) => {
  const { workspace } = requireWorkspace(locals);
  return json({ styles: normalizeTextStyles(await readTextStyles(workspace.id).catch(() => null)) });
};

/** PUT { styles: TextStyle[] }: the whole list, cleaned (at most twelve, values in the editor's ranges). Any member of the workspace. */
export const PUT: RequestHandler = async ({ locals, request }) => {
  const { workspace } = requireWorkspace(locals);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || !Array.isArray((body as { styles?: unknown }).styles)) throw error(400, "styles harus berupa daftar.");
  const styles = normalizeTextStyles(body);
  await writeTextStyles(workspace.id, { styles });
  return json({ styles });
};
