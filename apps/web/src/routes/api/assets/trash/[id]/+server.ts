import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { AssetTrashError, purgeAssetTrash, restoreTrashedAsset } from "@mokusocial/content-engine";
import { getStorageProvider } from "@mokusocial/storage";
import { requireWorkspace, requireWorkspaceAdmin } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { invalidateAssetInventory } from "$lib/server/asset-inventory";

/** POST — Pulihkan: the file goes back where it was (same id, same file). */
export const POST: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  try {
    const restored = await restoreTrashedAsset(params.id, workspace.id);
    invalidateAssetInventory();
    return json({ success: true, ...restored });
  } catch (failure) {
    if (failure instanceof AssetTrashError) return json({ error: failure.message }, { status: failure.status });
    throw failure;
  }
};

/** DELETE — Hapus permanen (workspace admins): the file leaves storage now. */
export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const storage = getStorageProvider();
  const purged = await purgeAssetTrash((key) => storage.delete(key), { workspaceId: workspace.id, ids: [params.id] });
  if (!purged.ids.length) return json({ error: "File ini sudah tidak ada di Tempat sampah." }, { status: 404 });
  return json({ success: true, ...purged });
};
