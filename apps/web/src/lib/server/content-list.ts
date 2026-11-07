import { db, schema } from "@mokusocial/database";
import { and, asc, desc, eq, getTableColumns, lt, sql } from "drizzle-orm";
import type { WorkflowStage } from "$lib/workflow";
import { thumbnailAssetIds } from "./content-thumbnails";
import { contentDownloads } from "./render-downloads";
import { contentPublications } from "./content-publications";
import { downloadSummaries } from "./content-downloads";
import { downloadLabel } from "../downloads";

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
export type KindFilter = "all" | "reel" | "carousel" | "image" | "recycle" | "incomplete";
export const KIND_FILTERS: KindFilter[] = ["all", "reel", "carousel", "image", "recycle", "incomplete"];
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
  sort?: SortOrder;
  q?: string;
  /** Unduhan (0044): true = downloaded at least once, false = never; undefined = both. */
  downloaded?: boolean;
  offset?: number;
  limit?: number;
}

/** ?downloaded=true|false (also 1/0); anything else is no filter. */
export function parseDownloaded(value: string | null | undefined): boolean | undefined {
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  return undefined;
}

/** Aggregate in SQL; only one bounded page crosses into application memory. */
export function buildContentListQueries({ workspaceId, stage = "all", kind = "all", sort = "newest", q = "", downloaded, offset = 0, limit = 24 }: ContentListQuery) {
  const inWorkspace = eq(schema.contents.workspaceId, workspaceId);
  const term = q.trim().slice(0, 120);
  // Explicit escape character works with and without MySQL NO_BACKSLASH_ESCAPES.
  const pattern = `%${term.replace(/[!%_]/g, (ch) => `!${ch}`)}%`;
  const search = term ? sql`(${schema.contents.title} like ${pattern} escape '!' or ${schema.contents.context} like ${pattern} escape '!')` : undefined;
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
      or (o.type = 'video' and ${headline} in ('', '""') and coalesce(json_extract(o.config, '$.layoutStyle'), '') like '%mokultur-white%')))
    or ${schema.contents.title} like 'karya ini:%'
    or not exists (select 1 from ${schema.captions} c where c.content_id = ${schema.contents.id})
    or ${newestCaption} like '%Catatan kurasi:%' or ${newestCaption} like '%Ada rasa dingin yang aneh setiap kali%'
    or ${newestCaption} like '%Narasi yang dibangun membawa kita menyelami kerapuhan identitas%')`;
  const ofKind = kind === "all" ? undefined
    : kind === "incomplete" ? incomplete
    : kind === "recycle"
      ? and(lt(schema.contents.createdAt, recycleCutoff), sql`exists (select 1 from ${schema.contentOutputs} o where o.content_id = ${schema.contents.id} and o.status collate utf8mb4_bin = 'rendered')`)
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
  const wasDownloaded = sql`exists (select 1 from ${schema.contentDownloads} d where d.content_id = ${schema.contents.id})`;
  const downloadCondition = downloaded === undefined ? undefined : downloaded ? wasDownloaded : sql`not ${wasDownloaded}`;
  const safeOffset = Number.isFinite(offset) ? Math.max(0, Math.floor(offset)) : 0;
  const safeLimit = Number.isFinite(limit) ? Math.min(100, Math.max(1, Math.floor(limit))) : 24;
  const join = eq(schema.contents.id, outputTotals.contentId);
  return {
    offset: safeOffset,
    page: db.select({
      ...getTableColumns(schema.contents),
      stage: workflowStage.as("stage"),
      outputCount: outputCount.mapWith(Number).as("outputCount"),
      renderedCount: renderedCount.mapWith(Number).as("renderedCount"),
    }).from(schema.contents).leftJoin(outputTotals, join)
      .where(and(inWorkspace, search, ofKind, downloadCondition, stage === "all" ? undefined : eq(workflowStage, stage)))
      .orderBy(...(sort === "oldest" ? [asc(schema.contents.createdAt), asc(schema.contents.id)]
        : sort === "updated" ? [desc(schema.contents.updatedAt), desc(schema.contents.id)]
        : [desc(schema.contents.createdAt), desc(schema.contents.id)]))
      .limit(safeLimit).offset(safeOffset),
    counts: db.select({ stage: workflowStage.as("stage"), total: sql<number>`count(*)`.mapWith(Number).as("total") })
      .from(schema.contents).leftJoin(outputTotals, join).where(and(inWorkspace, search, ofKind, downloadCondition)).groupBy(workflowStage),
  };
}

export async function listContents(query: ContentListQuery) {
  const queries = buildContentListQueries(query);
  const [rows, countRows] = await Promise.all([queries.page, queries.counts]);
  const counts: Record<StageFilter, number> = { all: 0, draft: 0, generated: 0, rendered: 0 };
  for (const row of countRows) {
    counts[row.stage] = row.total;
    counts.all += row.total;
  }
  const ids = rows.map((row) => row.id);
  const [thumbs, downloads, publications, taken] = await Promise.all([thumbnailAssetIds(ids), contentDownloads(ids), contentPublications(ids), downloadSummaries(ids)]);
  const contents = rows.map((row) => ({
    ...row,
    isProcessing: ["ingesting", "preparing", "rendering"].includes(row.contentStatus || ""),
    /** Asset for /api/assets/<id>/thumbnail, or null when the content has no media yet. */
    thumbAssetId: thumbs.get(row.id) ?? null,
    /** Rendered outputs to download from the list (/api/outputs/<id>/download: a file, or a ZIP of slides). */
    downloads: (downloads.get(row.id) || []).map((download) => ({
      outputId: download.outputId, name: download.name, kind: download.kind, stale: download.stale,
      files: download.files.length, href: `/api/outputs/${download.outputId}/download`,
    })),
    publication: publications.get(row.id) ?? null,
    /** Unduhan: the newest download (who, when, still the current render?) and how many there were. */
    downloaded: (() => {
      const summary = taken.get(row.id);
      return summary ? { count: summary.count, at: summary.last.downloadedAt, by: summary.last.by, label: downloadLabel(summary.last), freshness: summary.last.freshness, note: summary.last.note } : null;
    })(),
  }));
  const total = counts[query.stage || "all"];
  const nextOffset = queries.offset + contents.length;
  return { contents, counts, total, nextOffset, hasMore: nextOffset < total };
}
