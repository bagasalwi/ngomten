import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { purgeAssetTrash } from "@mokusocial/content-engine";
import { getStorageProvider } from "@mokusocial/storage";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";

/** DELETE — Kosongkan Tempat sampah (workspace admins): every trashed file of the workspace leaves storage now. */
export const DELETE: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const storage = getStorageProvider();
  let files = 0;
  let bytes = 0;
  // In rounds: purgeAssetTrash takes at most 200 entries at a time.
  for (let round = 0; round < 50; round++) {
    const ids = (await db.select({ id: schema.assetTrash.id }).from(schema.assetTrash).where(eq(schema.assetTrash.workspaceId, workspace.id)).limit(200)).map((row) => row.id);
    if (!ids.length) break;
    const purged = await purgeAssetTrash((key) => storage.delete(key), { workspaceId: workspace.id, ids });
    files += purged.ids.length;
    bytes += purged.bytes;
    if (!purged.ids.length) break;
  }
  return json({ success: true, files, bytes });
};
