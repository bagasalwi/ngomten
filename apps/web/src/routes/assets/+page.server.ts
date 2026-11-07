import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { getStorageProvider } from "@mokusocial/storage";
import { and, count, desc, eq, getTableColumns, inArray, notInArray, isNull } from "drizzle-orm";
import { RENDERED_ASSET_ROLES } from "$lib/asset-roles";
import { getAssetInventory, getRenderedInventory, inspectAssets } from "$lib/server/asset-inventory";
import { isAppAdmin, requireWorkspace } from "$lib/server/workspace";
import { listHeavyVideos } from "$lib/server/heavy-videos";

const PAGE_SIZE = 48;

export const load: PageServerLoad = async ({ locals, url }) => {
  const { user, workspace } = requireWorkspace(locals);
  const filter = ["all", "rendered", "local", "missing"].includes(url.searchParams.get("filter") || "")
    ? url.searchParams.get("filter")! : "all";
  const inventory = await getAssetInventory(workspace.id);
  const renderedRoles = [...RENDERED_ASSET_ROLES];
  const roleFilter = filter === "rendered" ? inArray(schema.mediaAssets.role, renderedRoles) : filter === "local" ? notInArray(schema.mediaAssets.role, renderedRoles) : undefined;
  // Assets belong to their content's workspace.
  // Media of contents in Tempat sampah stays out of the library (0045).
  const inWorkspace = and(eq(schema.contents.workspaceId, workspace.id), isNull(schema.contents.deletedAt))!;
  const total = filter === "missing" ? inventory.missingIds.length
    : (await db.select({ total: count() }).from(schema.mediaAssets)
      .innerJoin(schema.contents, eq(schema.contents.id, schema.mediaAssets.contentId))
      .where(and(inWorkspace, roleFilter)))[0].total;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const requestedPage = Number(url.searchParams.get("page") || 1);
  const page = Number.isFinite(requestedPage) ? Math.min(pages, Math.max(1, Math.floor(requestedPage))) : 1;
  const offset = (page - 1) * PAGE_SIZE;
  // Missing IDs are cached in display order; send at most one page of IDs to SQL.
  const missingPage = inventory.missingIds.slice(offset, offset + PAGE_SIZE);
  const storedRecords = await db.select(getTableColumns(schema.mediaAssets)).from(schema.mediaAssets)
    .innerJoin(schema.contents, eq(schema.contents.id, schema.mediaAssets.contentId))
    .where(and(inWorkspace, filter === "missing" ? inArray(schema.mediaAssets.id, missingPage.length ? missingPage : [""]) : roleFilter))
    .orderBy(desc(schema.mediaAssets.createdAt), desc(schema.mediaAssets.id))
    .limit(PAGE_SIZE).offset(filter === "missing" ? 0 : offset);
  const assets = await inspectAssets(storedRecords, getStorageProvider());
  let rendered = { renderedFileCount: 0, renderedFileBytes: 0, canDeleteRendered: false };
  // Bulk render cleanup works on the whole disk, so only the App Admin sees it.
  if (isAppAdmin(user)) {
    try {
      rendered = await getRenderedInventory();
    } catch (error) {
      console.error("Unable to scan rendered files for assets page", error);
    }
  }
  // Totals/missing membership can lag external file changes by up to 60 seconds.
  // Deletes through this app invalidate both inventory caches immediately.
  const { missingIds, ...totals } = inventory;
  const heavy = await listHeavyVideos(workspace.id).catch((error) => { console.error("Unable to list heavy source videos", error); return { videos: [], totalBytes: 0 }; });
  return { assets, ...totals, ...rendered, missingCount: missingIds.length, filter, page, pages, total, heavy };
};
