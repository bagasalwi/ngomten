import { db, schema } from "@ngomten/database";
import { isWorkKindId, type WorkKindId } from "@ngomten/caption-engine";
import { and, asc, desc, eq, exists, getTableColumns, gt, gte, inArray, isNotNull, isNull, lt, or, sql, type AnyColumn, type SQL } from "drizzle-orm";
import type { WorkflowStage } from "$lib/workflow";
import { thumbnailAssetIds } from "./content-thumbnails";
import { contentDownloads } from "./render-downloads";
import { contentPublications } from "./content-publications";
import { downloadSummaries } from "./content-downloads";
import { downloadLabel } from "../downloads";
import { isPipelineStage, pipelineStage as derivePipelineStage, CONTENT_FAILURES, PREPARING_STATUSES, PROCESSING_STATUSES, PUBLISHED_STATUSES, type PipelineStage } from "../pipeline";
import { displayTitle } from "@ngomten/shared";
import { dateBounds, parseDateField, parseDateFilter, presetRange, type DateField, type DateFilter } from "../content-filters";

export type StageFilter = WorkflowStage | "all";
export const STAGE_FILTERS: StageFilter[] = ["all", "draft", "generated", "rendered"];

export function parseStage(value: string | null | undefined): StageFilter {
  return STAGE_FILTERS.includes(value as StageFilter) ? (value as StageFilter) : "all";
}

/**
 * Contents with at least one output of this kind: a reel, a carousel, or a single image.
 * "recycle": rendered at least once and older than RECYCLE_AFTER_DAYS (Daur ulang candidates).
 * "incomplete" (Perlu dilengkapi): sample text left as if final (the old template caption's
 * "karya ini: …", "© SOURCE / OFFICIAL PRODUCTION COMMITTEE"), no headline on a reel that shows
 * one, or no caption yet (shared/placeholders.ts says the same for Render and Publikasikan).
 */
export type KindFilter = "all" | "reel" | "carousel" | "image" | "recycle" | "incomplete" | "failed";
export const KIND_FILTERS: KindFilter[] = ["all", "reel", "carousel", "image", "recycle", "incomplete", "failed"];
export const RECYCLE_AFTER_DAYS = 30;
export const parseKind = (value: string | null | undefined): KindFilter => KIND_FILTERS.includes(value as KindFilter) ? (value as KindFilter) : "all";

export type SortOrder = "newest" | "oldest" | "updated";
export const SORT_ORDERS: SortOrder[] = ["newest", "oldest", "updated"];
export const parseSort = (value: string | null | undefined): SortOrder => SORT_ORDERS.includes(value as SortOrder) ? (value as SortOrder) : "newest";

export interface ContentListQuery {
  /** Only this workspace's contents. */
  workspaceId: string;
  stage?: StageFilter;
  kind?: KindFilter;
  /** Jenis karya (Identitas, or the kind the captions were written as): anime, film, music, game… */
  work?: WorkKindId | null;
  sort?: SortOrder;
  q?: string;
  /**
   * Download (0044): true = downloaded at least once, false = never; "ready" = rendered, never
   * downloaded and not posted; "stale" = the newest download is no longer the current render.
   */
  downloaded?: DownloadedFilter;
  /** Publikasi: went live, has a post waiting, or neither. */
  posted?: PostedFilter;
  /** File (0051): "purged" = Hapus file removed its files (Buat ulang brings them back), "kept" = the rest. */
  files?: FilesFilter;
  /**
   * Arsip (0053): "only" = archived contents, "all" = both. Left out, archived ones stay out of the
   * list, except where someone looks for finished work: a search, Sudah dipublikasikan, File dihapus,
   * a source key.
   */
  archived?: ArchivedFilter;
  /** Tanggal: only contents made / rendered / downloaded on these WIB days (`dateBy`). */
  date?: DateFilter | null;
  dateBy?: DateField;
  /** pipelineStage (ingesting … published, failed): only contents at this step. */
  pipelineStage?: PipelineStage;
  /** Exact source keys ("x:1890…", from ?sourceKey= or ?source=<url>), for duplicate checks. */
  sourceKeys?: string[];
  /** Tempat sampah (0045): true lists only deleted contents; otherwise they are left out. */
  trash?: boolean;
  /** Keyset page after this position (?cursor= from nextCursor); offset is ignored with it. */
  cursor?: ListCursor | null;
  offset?: number;
  limit?: number;
}

/** A stable position in a sort order: the sort column's value and the id after it. */
export interface ListCursor { at: string; id: string }
export function encodeCursor(cursor: ListCursor): string {
  return Buffer.from(JSON.stringify([cursor.at, cursor.id])).toString("base64url");
}
export function decodeCursor(value: string | null | undefined): ListCursor | null {
  if (!value) return null;
  try {
    const [at, id] = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    return typeof at === "string" && typeof id === "string" && !Number.isNaN(Date.parse(at)) ? { at, id } : null;
  } catch {
    return null;
  }
}
export const parsePipelineStage = (value: string | null | undefined): PipelineStage | undefined => (isPipelineStage(value) ? value : undefined);

/** Publikasi: "yes" went live somewhere, "scheduled" has a post waiting (scheduled or on its way), "no" neither. */
export type PostedFilter = "yes" | "scheduled" | "no";
export const POSTED_FILTERS: PostedFilter[] = ["yes", "scheduled", "no"];
export const parsePosted = (value: string | null | undefined): PostedFilter | undefined => (POSTED_FILTERS.includes(value as PostedFilter) ? (value as PostedFilter) : undefined);
/** Publication statuses that are still on their way (as `publication-summary` reads them). */
const WAITING_STATUSES = ["pending", "scheduled", "queued", "publishing", "processing"];

export type FilesFilter = "purged" | "kept";
export const parseFiles = (value: string | null | undefined): FilesFilter | undefined => (value === "purged" || value === "kept" ? value : undefined);

export type ArchivedFilter = "only" | "all";
export const parseArchived = (value: string | null | undefined): ArchivedFilter | undefined => (value === "only" || value === "1" || value === "true" ? "only" : value === "all" ? "all" : undefined);

export type DownloadedFilter = boolean | "ready" | "stale";
/** ?downloaded=true|false (also 1/0)|ready|stale; anything else is no filter. */
export function parseDownloaded(value: string | null | undefined): DownloadedFilter | undefined {
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  if (value === "ready" || value === "stale") return value;
  return undefined;
}

/**
 * The list filters in a query string (Konten, GET /api/content, Tandai semua): everything but
 * paging. `error` names a Tanggal value that is not a preset or a day.
 */
export function parseListFilters(params: URLSearchParams, workspaceId: string, now = new Date()): { query: ContentListQuery; error?: string } {
  const date = parseDateFilter({ date: params.get("date"), from: params.get("from"), to: params.get("to") }, now);
  return {
    query: {
      workspaceId,
      stage: parseStage(params.get("stage")),
      kind: parseKind(params.get("kind")),
      work: isWorkKindId(params.get("work")) ? (params.get("work") as WorkKindId) : null,
      sort: parseSort(params.get("sort")),
      q: params.get("q") || "",
      downloaded: parseDownloaded(params.get("downloaded")),
      posted: parsePosted(params.get("posted")),
      files: parseFiles(params.get("files")),
      archived: parseArchived(params.get("archived")),
      date: date.filter,
      dateBy: parseDateField(params.get("dateBy")),
      trash: params.get("trash") === "1" || params.get("trash") === "true",
    },
    error: date.error,
  };
}

// --- Conditions on one content row (`contents`), shared by the list, its counts and quickCounts. ---
const renderedOutput = sql`exists (select 1 from ${schema.contentOutputs} o where o.content_id = ${schema.contents.id} and o.status collate utf8mb4_bin = 'rendered')`;
const wasDownloaded = sql`exists (select 1 from ${schema.contentDownloads} d where d.content_id = ${schema.contents.id})`;
const list = (values: readonly string[]) => sql.join(values.map((value) => sql`${value}`), sql`, `);
const published = sql`exists (select 1 from ${schema.publications} p where p.content_id = ${schema.contents.id} and lower(p.status) in (${list(PUBLISHED_STATUSES)}))`;
const waitingPost = sql`exists (select 1 from ${schema.publications} p where p.content_id = ${schema.contents.id} and lower(p.status) in (${list(WAITING_STATUSES)}))`;
function postedCondition(filter: PostedFilter | undefined): SQL | undefined {
  if (!filter) return undefined;
  if (filter === "yes") return published;
  if (filter === "scheduled") return waitingPost;
  return sql`(not ${published} and not ${waitingPost})`;
}
/** Dirender, belum di-download: something to take out that nobody took yet (posted ones are done). */
const readyToDownload = sql`(${renderedOutput} and not ${wasDownloaded} and not ${published})`;
/**
 * Di-download, versi lama: the newest download's output was edited (no longer "rendered") or has a
 * newer render, as `downloadFreshness` says for the row's badge. A removed output is not stale.
 */
const staleDownload = sql`exists (select 1 from ${schema.contentDownloads} d inner join ${schema.contentOutputs} o on o.id = d.output_id
  where d.content_id = ${schema.contents.id}
    and not exists (select 1 from ${schema.contentDownloads} d2 where d2.content_id = d.content_id and (d2.downloaded_at > d.downloaded_at or (d2.downloaded_at = d.downloaded_at and d2.id > d.id)))
    and ((d.render_id is not null and o.active_render_id is not null and d.render_id <> o.active_render_id) or coalesce(o.status, '') collate utf8mb4_bin <> 'rendered'))`;

function downloadedCondition(filter: DownloadedFilter | undefined): SQL | undefined {
  if (filter === undefined) return undefined;
  if (filter === "ready") return readyToDownload;
  if (filter === "stale") return staleDownload;
  return filter ? wasDownloaded : sql`not ${wasDownloaded}`;
}

/** Column operators (not raw SQL) so the Dates are written the way drizzle stores them (UTC). */
const within = (column: AnyColumn, start: Date | null, end: Date | null) => and(start ? gte(column, start) : undefined, end ? lt(column, end) : undefined);

/** Tanggal: made, a render finished, or downloaded between these instants. */
function dateCondition(bounds: { start: Date | null; end: Date | null }, field: DateField): SQL | undefined {
  const { start, end } = bounds;
  if (!start && !end) return undefined;
  if (field === "rendered") {
    return exists(db.select({ one: sql`1` }).from(schema.renders)
      .innerJoin(schema.contentOutputs, eq(schema.contentOutputs.id, schema.renders.outputId))
      .where(and(eq(schema.contentOutputs.contentId, schema.contents.id), eq(schema.renders.status, "completed"), within(schema.renders.completedAt, start, end))));
  }
  if (field === "downloaded") {
    return exists(db.select({ one: sql`1` }).from(schema.contentDownloads)
      .where(and(eq(schema.contentDownloads.contentId, schema.contents.id), within(schema.contentDownloads.downloadedAt, start, end))));
  }
  return within(schema.contents.createdAt, start, end);
}

/** Aggregate in SQL; only one bounded page crosses into application memory. */
export function buildContentListQueries({ workspaceId, stage = "all", kind = "all", work = null, sort = "newest", q = "", downloaded, posted, files, archived, date = null, dateBy = "created", pipelineStage, sourceKeys, trash = false, cursor = null, offset = 0, limit = 24 }: ContentListQuery) {
  // Deleted contents live in Tempat sampah only (0045).
  const inWorkspace = and(eq(schema.contents.workspaceId, workspaceId), trash ? sql`${schema.contents.deletedAt} is not null` : sql`${schema.contents.deletedAt} is null`);
  const term = q.trim().slice(0, 120);
  const showsArchived = trash || archived === "all" || (!archived && (Boolean(term) || posted === "yes" || files === "purged" || pipelineStage === "published" || Boolean(sourceKeys?.length)));
  const archivedCondition = archived === "only" ? isNotNull(schema.contents.archivedAt) : showsArchived ? undefined : isNull(schema.contents.archivedAt);
  // Explicit escape character works with and without MySQL NO_BACKSLASH_ESCAPES.
  const pattern = `%${term.replace(/[!%_]/g, (ch) => `!${ch}`)}%`;
  // Title and context, and the source: a post id ("1890…") or link finds its content.
  const search = term ? sql`(${schema.contents.title} like ${pattern} escape '!' or ${schema.contents.context} like ${pattern} escape '!'
    or ${schema.contents.sourceKey} like ${pattern} escape '!' or ${schema.contents.sourceExternalId} like ${pattern} escape '!' or ${schema.contents.sourceUrl} like ${pattern} escape '!')` : undefined;
  const bySource = sourceKeys?.length ? inArray(schema.contents.sourceKey, sourceKeys.slice(0, 100)) : undefined;
  // imageMode is "single" for a single image; json_extract quotes it in MariaDB, not in SQLite: like.
  const single = sql`coalesce(json_extract(o.config, '$.imageMode'), '') like '%single%'`;
  const kindCondition = kind === "reel" ? sql`o.type = 'video'` : kind === "carousel" ? sql`o.type = 'carousel' and not ${single}` : sql`o.type = 'carousel' and ${single}`;
  const recycleCutoff = new Date(Date.now() - RECYCLE_AFTER_DAYS * 86_400_000);
  // json_extract quotes strings in MariaDB (not in SQLite): patterns allow both.
  const headline = sql`coalesce(json_extract(o.config, '$.headline'), '')`;
  const source = sql`coalesce(json_extract(o.config, '$.source'), '')`;
  const newestCaption = sql`(select c.rendered_content from ${schema.captions} c where c.content_id = ${schema.contents.id} order by c.created_at desc limit 1)`;
  const incomplete = sql`(
    exists (select 1 from ${schema.contentOutputs} o where o.content_id = ${schema.contents.id} and (
      ${headline} like '%karya ini:%' or ${headline} like '%Ketika Batas Antara Realitas dan Ekspektasi%'
      or upper(${headline}) like '%JUDUL BERITA UTAMA%' or upper(${headline}) like '%BERITA KULTUR TERBARU%'
      or upper(${source}) like '%SOURCE / OFFICIAL PRODUCTION COMMITTEE%'
      or (o.type = 'video' and ${headline} in ('', '""') and coalesce(json_extract(o.config, '$.layoutStyle'), '') like '%classic-white%')))
    or ${schema.contents.title} like 'karya ini:%'
    or not exists (select 1 from ${schema.captions} c where c.content_id = ${schema.contents.id})
    or ${newestCaption} like '%Catatan kurasi:%' or ${newestCaption} like '%Ada rasa dingin yang aneh setiap kali%'
    or ${newestCaption} like '%Narasi yang dibangun membawa kita menyelami kerapuhan identitas%')`;
  const ofKind = kind === "all" ? undefined
    : kind === "incomplete" ? incomplete
    // Render gagal: a design whose last render failed (the dashboard's "perlu dikerjakan").
    : kind === "failed" ? sql`exists (select 1 from ${schema.contentOutputs} o where o.content_id = ${schema.contents.id} and o.status collate utf8mb4_bin = 'failed')`
    : kind === "recycle"
      ? and(lt(schema.contents.createdAt, recycleCutoff), renderedOutput)
      : sql`exists (select 1 from ${schema.contentOutputs} o where o.content_id = ${schema.contents.id} and ${kindCondition})`;
  const outputTotals = db.select({
    contentId: schema.contentOutputs.contentId,
    outputCount: sql<number>`count(*)`.as("output_count"),
    renderedCount: sql<number>`sum(case when ${schema.contentOutputs.status} collate utf8mb4_bin = 'rendered' then 1 else 0 end)`.as("rendered_count"),
  }).from(schema.contentOutputs).groupBy(schema.contentOutputs.contentId).as("output_totals");
  const outputCount = sql<number>`coalesce(${outputTotals.outputCount}, 0)`;
  const renderedCount = sql<number>`coalesce(${outputTotals.renderedCount}, 0)`;
  // Keep precedence synchronized with getWorkflowStage: all rendered wins even for drafts.
  const workflowStage = sql<WorkflowStage>`case
    when ${outputCount} > 0 and ${renderedCount} = ${outputCount} then 'rendered'
    when coalesce(nullif(${schema.contents.contentStatus}, ''), 'draft') collate utf8mb4_bin in
      ('draft', 'ingesting', 'ingested', 'preparing', 'ingest_failed', 'processing_failed', 'caption_failed') then 'draft'
    else 'generated' end`;
  const filesCondition = files === "purged" ? isNotNull(schema.contents.mediaPurgedAt) : files === "kept" ? isNull(schema.contents.mediaPurgedAt) : undefined;
  const downloadCondition = and(downloadedCondition(downloaded), postedCondition(posted), filesCondition, archivedCondition);
  const onDate = date ? dateCondition(dateBounds(date), dateBy) : undefined;
  // Jenis karya: Identitas (a manual entity_type row) decides; without one, the kind a caption run detected.
  const ofWork = work ? sql`exists (select 1 from ${schema.contentMetadata} m where m.content_id = ${schema.contents.id} and m.\`key\` = 'entity_type' and m.value = ${work}
    and (coalesce(m.source_name, '') <> 'detected' or not exists (select 1 from ${schema.contentMetadata} m2 where m2.content_id = ${schema.contents.id} and m2.\`key\` = 'entity_type' and coalesce(m2.source_name, '') <> 'detected')))` : undefined;
  // pipelineStage in SQL, in the same order as $lib/pipeline's pipelineStage().
  const status = sql`lower(coalesce(nullif(${schema.contents.contentStatus}, ''), 'draft'))`;
  const hasCaption = sql`exists (select 1 from ${schema.captions} c where c.content_id = ${schema.contents.id})`;
  const renderFailed = sql`exists (select 1 from ${schema.contentOutputs} o where o.content_id = ${schema.contents.id} and o.status collate utf8mb4_bin = 'failed')`;
  const allRendered = sql`(${outputCount} > 0 and ${renderedCount} = ${outputCount})`;
  const pipelineStageSql = sql<PipelineStage>`case
    when ${published} then 'published'
    when ${wasDownloaded} then 'downloaded'
    when ${status} in (${list(CONTENT_FAILURES)}) then 'failed'
    when ${status} in (${list(PROCESSING_STATUSES)}) then 'ingesting'
    when ${renderFailed} and not ${allRendered} then 'failed'
    when ${allRendered} then 'rendered'
    when ${schema.contents.curatedAt} is not null then 'curated'
    when ${hasCaption} then 'caption_ready'
    when ${status} in (${list(PREPARING_STATUSES)}) and coalesce(${schema.contents.sourceType}, '') <> 'manual' then 'ingesting'
    else 'awaiting_caption' end`;
  const pipelineCondition = pipelineStage ? sql`(${pipelineStageSql}) = ${pipelineStage}` : undefined;
  // Keyset paging: rows strictly after the cursor in the chosen order (ties broken by id).
  const sortColumn = sort === "updated" ? schema.contents.updatedAt : schema.contents.createdAt;
  const descending = sort !== "oldest";
  const cursorAt = cursor ? new Date(cursor.at) : null;
  // Column operators (not raw SQL) so the Date is written the way drizzle stores it (UTC).
  const afterCursor = cursor && cursorAt
    ? (descending
      ? or(lt(sortColumn, cursorAt), and(eq(sortColumn, cursorAt), lt(schema.contents.id, cursor.id)))
      : or(gt(sortColumn, cursorAt), and(eq(sortColumn, cursorAt), gt(schema.contents.id, cursor.id))))
    : undefined;
  const safeOffset = cursor ? 0 : Number.isFinite(offset) ? Math.max(0, Math.floor(offset)) : 0;
  const safeLimit = Number.isFinite(limit) ? Math.min(100, Math.max(1, Math.floor(limit))) : 24;
  const join = eq(schema.contents.id, outputTotals.contentId);
  // "Siap render" is what can be rendered now: a content whose files were deleted has to be made again
  // first (Buat ulang), so it is not listed or counted there; File dihapus and Semua have it.
  const inStage = stage === "all" ? undefined : and(eq(workflowStage, stage), stage === "generated" ? isNull(schema.contents.mediaPurgedAt) : undefined);
  return {
    offset: safeOffset,
    page: db.select({
      ...getTableColumns(schema.contents),
      stage: workflowStage.as("stage"),
      pipelineStage: pipelineStageSql.as("pipelineStage"),
      outputCount: outputCount.mapWith(Number).as("outputCount"),
      renderedCount: renderedCount.mapWith(Number).as("renderedCount"),
    }).from(schema.contents).leftJoin(outputTotals, join)
      .where(and(inWorkspace, search, bySource, ofKind, ofWork, downloadCondition, onDate, pipelineCondition, afterCursor, inStage))
      .orderBy(...(sort === "oldest" ? [asc(schema.contents.createdAt), asc(schema.contents.id)]
        : sort === "updated" ? [desc(schema.contents.updatedAt), desc(schema.contents.id)]
        : [desc(schema.contents.createdAt), desc(schema.contents.id)]))
      .limit(safeLimit).offset(safeOffset),
    counts: db.select({
      stage: workflowStage.as("stage"),
      total: sql<number>`count(*)`.mapWith(Number).as("total"),
      /** Of these, the ones whose files are gone. */
      withoutFiles: sql<number>`sum(case when ${schema.contents.mediaPurgedAt} is null then 0 else 1 end)`.mapWith(Number).as("without_files"),
    })
      .from(schema.contents).leftJoin(outputTotals, join).where(and(inWorkspace, search, bySource, ofKind, ofWork, downloadCondition, onDate, pipelineCondition)).groupBy(workflowStage),
  };
}

export async function listContents(query: ContentListQuery) {
  const queries = buildContentListQueries(query);
  const [rows, countRows] = await Promise.all([queries.page, queries.counts]);
  const counts: Record<StageFilter, number> = { all: 0, draft: 0, generated: 0, rendered: 0 };
  for (const row of countRows) {
    counts[row.stage] = row.stage === "generated" ? row.total - row.withoutFiles : row.total;
    counts.all += row.total;
  }
  const ids = rows.map((row) => row.id);
  const [thumbs, downloads, publications, taken] = await Promise.all([thumbnailAssetIds(ids), contentDownloads(ids), contentPublications(ids), downloadSummaries(ids)]);
  const contents = rows.map((row) => ({
    ...row,
    /** The name to show: title, or a placeholder ("X Post 1890…") while it has none (title stays null). */
    displayTitle: displayTitle(row),
    /** failed: why (the content's status, or a failed render). */
    failureReason: row.pipelineStage === "failed" ? derivePipelineStage({
      contentStatus: row.contentStatus, sourceType: row.sourceType, hasCaption: true, curatedAt: row.curatedAt,
      outputCount: row.outputCount, renderedCount: row.renderedCount, renderFailed: true, downloaded: false, published: false,
    }).failureReason : null,
    isProcessing: ["ingesting", "preparing", "rendering"].includes(row.contentStatus || ""),
    /** Asset for /api/assets/<id>/thumbnail, or null when the content has no media yet. */
    thumbAssetId: thumbs.get(row.id) ?? null,
    /** Rendered outputs to download from the list (/api/outputs/<id>/download: a file, or a ZIP of slides). */
    downloads: (downloads.get(row.id) || []).map((download) => ({
      outputId: download.outputId, name: download.name, kind: download.kind, stale: download.stale,
      files: download.files.length, href: `/api/outputs/${download.outputId}/download`,
    })),
    publication: publications.get(row.id) ?? null,
    /** Download: the newest download (who, when, still the current render?) and how many there were. */
    downloaded: (() => {
      const summary = taken.get(row.id);
      return summary ? { count: summary.count, at: summary.last.downloadedAt, by: summary.last.by, channel: summary.last.channel, label: downloadLabel(summary.last), freshness: summary.last.freshness, note: summary.last.note } : null;
    })(),
  }));
  const total = counts[query.stage || "all"];
  const nextOffset = queries.offset + contents.length;
  // The cursor continues from the last row whatever was added or deleted meanwhile.
  const limit = Number.isFinite(query.limit) ? Math.min(100, Math.max(1, Math.floor(query.limit!))) : 24;
  const last = rows.at(-1);
  const sortValue = last ? (query.sort === "updated" ? last.updatedAt : last.createdAt) : null;
  const nextCursor = last && sortValue && rows.length === limit ? encodeCursor({ at: new Date(sortValue).toISOString(), id: last.id }) : null;
  return { contents, counts, total, nextOffset, hasMore: query.cursor ? Boolean(nextCursor) : nextOffset < total, nextCursor };
}

/**
 * Ids of every content a filter lists (Tandai semua), page by page in its order, at most `max`.
 * `more` says there were others past the limit.
 */
export async function contentIdsMatching(query: ContentListQuery, max = 1000): Promise<{ ids: string[]; more: boolean }> {
  const ids: string[] = [];
  let cursor: ListCursor | null = null;
  for (;;) {
    const rows: Array<{ id: string; createdAt: Date; updatedAt: Date }> = await buildContentListQueries({ ...query, cursor, offset: 0, limit: 100 }).page;
    for (const row of rows) {
      if (ids.length >= max) return { ids, more: true };
      ids.push(row.id);
    }
    const last: { id: string; createdAt: Date; updatedAt: Date } | undefined = rows.at(-1);
    if (!last || rows.length < 100) return { ids, more: false };
    cursor = { at: new Date(query.sort === "updated" ? last.updatedAt : last.createdAt).toISOString(), id: last.id };
  }
}

/**
 * Konten's shortcuts, over the whole workspace outside Tempat sampah: made, rendered and downloaded
 * today (WIB), everything rendered that is still waiting to be downloaded, what went live, and Arsip.
 */
export function buildQuickCountsQuery(workspaceId: string, now = new Date()) {
  const today = dateBounds(presetRange("today", now));
  const count = (condition: SQL | undefined) => sql<number>`coalesce(sum(case when ${condition} then 1 else 0 end), 0)`.mapWith(Number);
  // Each number is what its shortcut lists: archived contents only where that list shows them.
  const listed = (condition: SQL | undefined) => count(and(condition, isNull(schema.contents.archivedAt)));
  return db.select({
    createdToday: listed(dateCondition(today, "created")),
    renderedToday: listed(dateCondition(today, "rendered")),
    downloadedToday: listed(dateCondition(today, "downloaded")),
    ready: listed(readyToDownload),
    published: count(published),
    archived: count(isNotNull(schema.contents.archivedAt)),
    purged: count(isNotNull(schema.contents.mediaPurgedAt)),
  }).from(schema.contents).where(and(eq(schema.contents.workspaceId, workspaceId), isNull(schema.contents.deletedAt)));
}
export async function quickCounts(workspaceId: string, now = new Date()) {
  const [row] = await buildQuickCountsQuery(workspaceId, now);
  return row ?? { createdToday: 0, renderedToday: 0, downloadedToday: 0, ready: 0, published: 0, archived: 0, purged: 0 };
}
