import { db, schema } from "@mokusocial/database";
import { and, asc, desc, eq, getTableColumns, lt, sql } from "drizzle-orm";
import type { WorkflowStage } from "$lib/workflow";
import { thumbnailAssetIds } from "./content-thumbnails";
import { contentDownloads } from "./render-downloads";
import { contentPublications } from "./content-publications";

export type StageFilter = WorkflowStage | "all";
export const STAGE_FILTERS: StageFilter[] = ["all", "draft", "generated", "rendered"];

export function parseStage(value: string | null | undefined): StageFilter {
  return STAGE_FILTERS.includes(value as StageFilter) ? (value as StageFilter) : "all";
}

/**
 * Contents with at least one output of this kind: a reel, a carousel, or a single image.
 * "recycle": rendered at least once and older than RECYCLE_AFTER_DAYS (Daur ulang candidates).
 */
export type KindFilter = "all" | "reel" | "carousel" | "image" | "recycle";
export const KIND_FILTERS: KindFilter[] = ["all", "reel", "carousel", "image", "recycle"];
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
  offset?: number;
  limit?: number;
}

/** Aggregate in SQL; only one bounded page crosses into application memory. */
export function buildContentListQueries({ workspaceId, stage = "all", kind = "all", sort = "newest", q = "", offset = 0, limit = 24 }: ContentListQuery) {
  const inWorkspace = eq(schema.contents.workspaceId, workspaceId);
  const term = q.trim().slice(0, 120);
  // Explicit escape character works with and without MySQL NO_BACKSLASH_ESCAPES.
  const pattern = `%${term.replace(/[!%_]/g, (ch) => `!${ch}`)}%`;
  const search = term ? sql`(${schema.contents.title} like ${pattern} escape '!' or ${schema.contents.context} like ${pattern} escape '!')` : undefined;
  // imageMode is "single" for a single image; json_extract quotes it in MariaDB, not in SQLite: like.
  const single = sql`coalesce(json_extract(o.config, '$.imageMode'), '') like '%single%'`;
  const kindCondition = kind === "reel" ? sql`o.type = 'video'` : kind === "carousel" ? sql`o.type = 'carousel' and not ${single}` : sql`o.type = 'carousel' and ${single}`;
  const recycleCutoff = new Date(Date.now() - RECYCLE_AFTER_DAYS * 86_400_000);
  const ofKind = kind === "all" ? undefined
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
      .where(and(inWorkspace, search, ofKind, stage === "all" ? undefined : eq(workflowStage, stage)))
      .orderBy(...(sort === "oldest" ? [asc(schema.contents.createdAt), asc(schema.contents.id)]
        : sort === "updated" ? [desc(schema.contents.updatedAt), desc(schema.contents.id)]
        : [desc(schema.contents.createdAt), desc(schema.contents.id)]))
      .limit(safeLimit).offset(safeOffset),
    counts: db.select({ stage: workflowStage.as("stage"), total: sql<number>`count(*)`.mapWith(Number).as("total") })
      .from(schema.contents).leftJoin(outputTotals, join).where(and(inWorkspace, search, ofKind)).groupBy(workflowStage),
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
  const [thumbs, downloads, publications] = await Promise.all([thumbnailAssetIds(ids), contentDownloads(ids), contentPublications(ids)]);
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
  }));
  const total = counts[query.stage || "all"];
  const nextOffset = queries.offset + contents.length;
  return { contents, counts, total, nextOffset, hasMore: nextOffset < total };
}
