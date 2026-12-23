import type { PageServerLoad } from "./$types";
import { db, schema } from "@ngomten/database";
import { inArray } from "drizzle-orm";
import { TRASH_DAYS } from "@ngomten/content-engine";
import { listContents, parseListFilters, quickCounts, type KindFilter, type SortOrder, type StageFilter } from "$lib/server/content-list";
import { requireWorkspace } from "$lib/server/workspace";
import { wibDay } from "$lib/content-filters";

/** The table or the thumbnail grid, remembered per browser. */
const CONTENT_VIEW_COOKIE = "ngomten_content_view";

export const load: PageServerLoad = async ({ url, locals, cookies }) => {
  const { workspace, membership } = requireWorkspace(locals);
  // A Tanggal value that is not a preset or a day is ignored here (the API answers 400).
  const { query } = parseListFilters(url.searchParams, workspace.id);
  const { q = "", trash = false, date, dateBy } = query;
  const stage: StageFilter = query.stage ?? "all";
  const kind: KindFilter = query.kind ?? "all";
  const sort: SortOrder = query.sort ?? "newest";
  const downloaded = query.downloaded === undefined ? "all" : query.downloaded === true ? "yes" : query.downloaded === false ? "no" : query.downloaded;
  const view = cookies.get(CONTENT_VIEW_COOKIE) === "grid" ? "grid" : "table";
  const [list, shortcuts] = await Promise.all([
    listContents({ ...query, limit: 24 }),
    // Hari ini · Dirender · Di-download · Dirender, belum di-download (not in Tempat sampah).
    trash ? null : quickCounts(workspace.id),
  ]);
  // Who moved each content to the trash, by name.
  const deleterIds = trash ? [...new Set(list.contents.map((content) => content.deletedBy).filter((id): id is string => Boolean(id)))] : [];
  const deleters = deleterIds.length ? await db.select({ id: schema.users.id, name: schema.users.name, username: schema.users.username }).from(schema.users).where(inArray(schema.users.id, deleterIds)) : [];
  const deleterName = new Map(deleters.map((user) => [user.id, user.username ? `@${user.username}` : user.name]));
  return {
    ...list,
    contents: list.contents.map((content) => ({ ...content, deletedByName: content.deletedBy ? deleterName.get(content.deletedBy) ?? null : null })),
    stage, kind, sort, q, downloaded, view, trash,
    posted: query.posted ?? "all",
    files: query.files ?? "all",
    archived: query.archived ?? "hide",
    workspaceId: workspace.id,
    date: date ?? null,
    dateBy: dateBy ?? "created",
    work: query.work ?? "all",
    shortcuts,
    /** WIB day the page was made on: the date dialog's latest day and the labels' year. */
    today: wibDay(),
    trashDays: TRASH_DAYS,
    // Hapus permanen: workspace admins only.
    canPurge: membership.role === "admin",
  };
};
