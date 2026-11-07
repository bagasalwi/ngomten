import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { inArray } from "drizzle-orm";
import { TRASH_DAYS } from "@mokusocial/content-engine";
import { listContents, parseDownloaded, parseKind, parseSort, parseStage } from "$lib/server/content-list";
import { requireWorkspace } from "$lib/server/workspace";

/** The table or the thumbnail grid, remembered per browser. */
const CONTENT_VIEW_COOKIE = "mokusocial_content_view";

export const load: PageServerLoad = async ({ url, locals, cookies }) => {
  const { workspace, membership } = requireWorkspace(locals);
  const stage = parseStage(url.searchParams.get("stage"));
  const kind = parseKind(url.searchParams.get("kind"));
  const sort = parseSort(url.searchParams.get("sort"));
  const q = url.searchParams.get("q") || "";
  const downloadedFilter = parseDownloaded(url.searchParams.get("downloaded"));
  const downloaded = downloadedFilter === undefined ? "all" : downloadedFilter ? "yes" : "no";
  // Tempat sampah (0045): deleted contents, restorable for TRASH_DAYS.
  const trash = url.searchParams.get("trash") === "1";
  const view = cookies.get(CONTENT_VIEW_COOKIE) === "grid" ? "grid" : "table";
  const list = await listContents({ workspaceId: workspace.id, stage, kind, sort, q, downloaded: downloadedFilter, trash, limit: 24 });
  // Who moved each content to the trash, by name.
  const deleterIds = trash ? [...new Set(list.contents.map((content) => content.deletedBy).filter((id): id is string => Boolean(id)))] : [];
  const deleters = deleterIds.length ? await db.select({ id: schema.users.id, name: schema.users.name, username: schema.users.username }).from(schema.users).where(inArray(schema.users.id, deleterIds)) : [];
  const deleterName = new Map(deleters.map((user) => [user.id, user.username ? `@${user.username}` : user.name]));
  return {
    ...list,
    contents: list.contents.map((content) => ({ ...content, deletedByName: content.deletedBy ? deleterName.get(content.deletedBy) ?? null : null })),
    stage, kind, sort, q, downloaded, view, trash,
    trashDays: TRASH_DAYS,
    // Hapus permanen: workspace admins only.
    canPurge: membership.role === "admin",
  };
};
