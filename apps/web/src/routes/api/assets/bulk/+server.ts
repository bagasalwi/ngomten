import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, eq, getTableColumns, inArray } from "drizzle-orm";
import { requireWorkspace } from "$lib/server/workspace";
import { isSameOrigin } from "$lib/server/users";
import { isRenderedRole } from "$lib/asset-roles";
import { assetUsage, cleanFolder, trashContentFile, trashLibraryFile } from "$lib/server/asset-library";

const MAX = 200;
const idList = (value: unknown) => (Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === "string" && id.length > 0))].slice(0, MAX) : []);

/**
 * POST { action, ids?, libraryIds?, force?, folder? }
 *   action "check": 200 { inUse: [{ id, name, uses }] }, the source files a design still uses
 *     (what the page says before it asks "Hapus?").
 *   action "delete": the files go to Tempat sampah. Source files a design still uses answer
 *     409 { error, inUse: [{ id, name, uses }] } unless `force`.
 *   action "move": the Pustaka files move to the Koleksi `folder` (null: none).
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace, user } = requireWorkspace(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const ids = idList(body?.ids);
  const libraryIds = idList(body?.libraryIds);
  if (!ids.length && !libraryIds.length) return json({ error: "Pilih file dulu." }, { status: 400 });

  const library = libraryIds.length
    ? await db.select().from(schema.workspaceAssets).where(and(eq(schema.workspaceAssets.workspaceId, workspace.id), inArray(schema.workspaceAssets.id, libraryIds)))
    : [];

  if (body?.action === "move") {
    if (!library.length) return json({ error: "Koleksi hanya untuk file Pustaka." }, { status: 400 });
    const folder = cleanFolder(body?.folder);
    await db.update(schema.workspaceAssets).set({ folder, updatedAt: new Date() }).where(inArray(schema.workspaceAssets.id, library.map((asset) => asset.id)));
    return json({ moved: library.length, folder });
  }
  if (body?.action !== "delete" && body?.action !== "check") return json({ error: "Aksi tidak dikenal." }, { status: 400 });

  // Content files belong to their content's workspace; files of contents in Tempat sampah stay there.
  const assets = ids.length
    ? await db.select(getTableColumns(schema.mediaAssets)).from(schema.mediaAssets)
      .innerJoin(schema.contents, eq(schema.contents.id, schema.mediaAssets.contentId))
      .where(and(eq(schema.contents.workspaceId, workspace.id), inArray(schema.mediaAssets.id, ids)))
    : [];
  if (body?.action === "check" || !body?.force) {
    const inUse: Array<{ id: string; name: string; uses: Awaited<ReturnType<typeof assetUsage>> }> = [];
    for (const asset of assets) {
      if (isRenderedRole(asset.role)) continue;
      const uses = await assetUsage(asset);
      if (uses.length) inUse.push({ id: asset.id, name: asset.originalFilename || asset.id, uses });
    }
    if (body?.action === "check") return json({ inUse });
    if (inUse.length) return json({ error: `${inUse.length} file masih dipakai desain.`, inUse }, { status: 409 });
  }
  for (const asset of assets) await trashContentFile(asset, workspace.id, user.id);
  for (const asset of library) await trashLibraryFile(asset, user.id);
  return json({ deleted: assets.length + library.length });
};
