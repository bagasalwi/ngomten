import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { getStorageProvider } from "@mokusocial/storage";
import { TRASH_DAYS } from "@mokusocial/content-engine";
import { and, asc, count, desc, eq, getTableColumns, inArray, notInArray, isNull, sum } from "drizzle-orm";
import { RENDERED_ASSET_ROLES } from "$lib/asset-roles";
import { getAssetInventory, getRenderedInventory, inspectAssets } from "$lib/server/asset-inventory";
import { contentAssetSearch, librarySummary, libraryView, listLibrary, type LibrarySort } from "$lib/server/asset-library";
import { isAppAdmin, requireWorkspace } from "$lib/server/workspace";
import { listHeavyVideos } from "$lib/server/heavy-videos";

const PAGE_SIZE = 48;
const TABS = ["content", "library", "trash"] as const;
const FILTERS = ["all", "rendered", "local", "missing"] as const;
const SORTS: LibrarySort[] = ["newest", "oldest", "name", "largest"];
const pick = <T extends string>(value: string | null, allowed: readonly T[], fallback: T): T => (allowed.includes(value as T) ? (value as T) : fallback);

export const load: PageServerLoad = async ({ locals, url }) => {
  const { user, workspace, membership } = requireWorkspace(locals);
  const tab = pick(url.searchParams.get("tab"), TABS, "content");
  const filter = pick(url.searchParams.get("filter"), FILTERS, "all");
  const sort = pick(url.searchParams.get("sort"), SORTS, "newest");
  const type = pick(url.searchParams.get("type"), ["all", "image", "video"] as const, "all");
  const q = (url.searchParams.get("q") || "").trim().slice(0, 120);
  const folderParam = url.searchParams.get("folder");
  const requestedPage = Number(url.searchParams.get("page") || 1);
  const pageOf = (total: number) => {
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Number.isFinite(requestedPage) ? Math.min(pages, Math.max(1, Math.floor(requestedPage))) : 1;
    return { pages, page, offset: (page - 1) * PAGE_SIZE };
  };

  const [inventory, library, [trashTotals]] = await Promise.all([
    getAssetInventory(workspace.id),
    librarySummary(workspace.id),
    db.select({ files: count(), bytes: sum(schema.assetTrash.sizeBytes) }).from(schema.assetTrash).where(eq(schema.assetTrash.workspaceId, workspace.id)),
  ]);
  const { missingIds, ...totals } = inventory;
  const shared = {
    tab, filter, sort, type, q, folder: folderParam ?? "", ...totals, missingCount: missingIds.length,
    library: { files: library.files, bytes: library.bytes, folders: library.folders },
    trash: { files: trashTotals?.files ?? 0, bytes: Number(trashTotals?.bytes ?? 0), days: TRASH_DAYS },
    // Hapus permanen and Kosongkan: workspace admins only.
    canPurge: membership.role === "admin",
  };

  if (tab === "library") {
    const where = { q, type: type === "all" ? undefined : type, folder: folderParam === null || folderParam === "" ? undefined : folderParam === "-" ? null : folderParam, sort } as const;
    const first = await listLibrary(workspace.id, { ...where, limit: 1 });
    const paging = pageOf(first.total);
    const list = await listLibrary(workspace.id, { ...where, limit: PAGE_SIZE, offset: paging.offset });
    return { ...shared, ...paging, total: list.total, items: list.items.map(libraryView), assets: [], trashed: [], heavy: { videos: [], totalBytes: 0 }, renderedFileCount: 0, renderedFileBytes: 0, canDeleteRendered: false };
  }

  if (tab === "trash") {
    const entries = await db.select({
      id: schema.assetTrash.id, kind: schema.assetTrash.kind, contentId: schema.assetTrash.contentId, name: schema.assetTrash.name, type: schema.assetTrash.type,
      storageKey: schema.assetTrash.storageKey, sizeBytes: schema.assetTrash.sizeBytes, deletedAt: schema.assetTrash.deletedAt, deletedBy: schema.assetTrash.deletedBy,
    }).from(schema.assetTrash).where(eq(schema.assetTrash.workspaceId, workspace.id)).orderBy(desc(schema.assetTrash.deletedAt), asc(schema.assetTrash.id)).limit(200);
    const userIds = [...new Set(entries.map((entry) => entry.deletedBy).filter((id): id is string => Boolean(id)))];
    const contentIds = [...new Set(entries.map((entry) => entry.contentId).filter((id): id is string => Boolean(id)))];
    const [users, contents] = await Promise.all([
      userIds.length ? db.select({ id: schema.users.id, name: schema.users.name, username: schema.users.username }).from(schema.users).where(inArray(schema.users.id, userIds)) : [],
      contentIds.length ? db.select({ id: schema.contents.id, title: schema.contents.title }).from(schema.contents).where(and(eq(schema.contents.workspaceId, workspace.id), inArray(schema.contents.id, contentIds))) : [],
    ]);
    const userName = new Map(users.map((row) => [row.id, row.username ? `@${row.username}` : row.name]));
    const contentTitle = new Map(contents.map((row) => [row.id, row.title || "Konten tanpa judul"]));
    const trashed = entries.map((entry) => ({
      ...entry, deletedByName: entry.deletedBy ? userName.get(entry.deletedBy) ?? null : null,
      contentTitle: entry.contentId ? contentTitle.get(entry.contentId) ?? null : null,
      // A content file whose content is gone cannot go back.
      restorable: entry.kind === "library" || Boolean(entry.contentId && contentTitle.has(entry.contentId)),
      purgeAt: new Date(new Date(entry.deletedAt).getTime() + TRASH_DAYS * 86_400_000),
    }));
    return { ...shared, page: 1, pages: 1, total: trashed.length, items: [], assets: [], trashed, heavy: { videos: [], totalBytes: 0 }, renderedFileCount: 0, renderedFileBytes: 0, canDeleteRendered: false };
  }

  const renderedRoles = [...RENDERED_ASSET_ROLES];
  const roleFilter = filter === "rendered" ? inArray(schema.mediaAssets.role, renderedRoles) : filter === "local" ? notInArray(schema.mediaAssets.role, renderedRoles) : undefined;
  // Assets belong to their content's workspace.
  // Media of contents in Tempat sampah stays out of the library (0045).
  const inWorkspace = and(eq(schema.contents.workspaceId, workspace.id), isNull(schema.contents.deletedAt))!;
  const narrowed = and(inWorkspace, type === "all" ? undefined : eq(schema.mediaAssets.type, type), q ? contentAssetSearch(q) : undefined);
  // Missing IDs are cached in display order; with a search or a type they are narrowed in SQL.
  const where = filter === "missing" ? and(narrowed, inArray(schema.mediaAssets.id, missingIds.length ? missingIds.slice(0, 2000) : [""])) : and(narrowed, roleFilter);
  const [{ total }] = await db.select({ total: count() }).from(schema.mediaAssets)
    .innerJoin(schema.contents, eq(schema.contents.id, schema.mediaAssets.contentId)).where(where);
  const paging = pageOf(total);
  const order = sort === "oldest" ? [asc(schema.mediaAssets.createdAt), asc(schema.mediaAssets.id)]
    : sort === "name" ? [asc(schema.mediaAssets.originalFilename), asc(schema.mediaAssets.id)]
    : sort === "largest" ? [desc(schema.mediaAssets.sizeBytes), desc(schema.mediaAssets.id)]
    : [desc(schema.mediaAssets.createdAt), desc(schema.mediaAssets.id)];
  const storedRecords = await db.select({ ...getTableColumns(schema.mediaAssets), contentTitle: schema.contents.title }).from(schema.mediaAssets)
    .innerJoin(schema.contents, eq(schema.contents.id, schema.mediaAssets.contentId))
    .where(where).orderBy(...order).limit(PAGE_SIZE).offset(paging.offset);
  const assets = (await inspectAssets(storedRecords, getStorageProvider())).map((asset) => ({ ...asset, contentTitle: asset.contentTitle || "Konten tanpa judul" }));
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
  const heavy = await listHeavyVideos(workspace.id).catch((error) => { console.error("Unable to list heavy source videos", error); return { videos: [], totalBytes: 0 }; });
  return { ...shared, ...rendered, ...paging, total, assets, items: [], trashed: [], heavy };
};
