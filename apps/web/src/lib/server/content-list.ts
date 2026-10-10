import { db, schema } from "@mokusocial/database";
import { desc, inArray, like, or } from "drizzle-orm";
import { getWorkflowProgress, getWorkflowStage, type WorkflowStage } from "$lib/workflow";

export type StageFilter = WorkflowStage | "all";
export const STAGE_FILTERS: StageFilter[] = ["all", "draft", "generated", "rendered"];

export function parseStage(value: string | null | undefined): StageFilter {
  return STAGE_FILTERS.includes(value as StageFilter) ? (value as StageFilter) : "all";
}

export interface ContentListQuery {
  stage?: StageFilter;
  q?: string;
  offset?: number;
  limit?: number;
}

/**
 * Stage depends on each content's outputs, so filtering and counting happen
 * over light rows (id, status) before loading the full rows for one page.
 * Counts always cover the whole library (narrowed by search), never just a page.
 */
export async function listContents({ stage = "all", q = "", offset = 0, limit = 24 }: ContentListQuery = {}) {
  const term = q.trim().slice(0, 120);
  const pattern = `%${term.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  const light = await db
    .select({ id: schema.contents.id, contentStatus: schema.contents.contentStatus })
    .from(schema.contents)
    .where(term ? or(like(schema.contents.title, pattern), like(schema.contents.context, pattern)) : undefined)
    .orderBy(desc(schema.contents.createdAt));

  const ids = light.map((row) => row.id);
  const outputRows = ids.length
    ? await db.select({ contentId: schema.contentOutputs.contentId, status: schema.contentOutputs.status }).from(schema.contentOutputs).where(inArray(schema.contentOutputs.contentId, ids))
    : [];
  const outputsByContent = new Map<string, { status: string | null }[]>();
  for (const row of outputRows) outputsByContent.set(row.contentId, [...(outputsByContent.get(row.contentId) || []), row]);

  const counts: Record<StageFilter, number> = { all: light.length, draft: 0, generated: 0, rendered: 0 };
  const matching: string[] = [];
  for (const row of light) {
    const rowStage = getWorkflowStage(row, outputsByContent.get(row.id) || []);
    counts[rowStage] += 1;
    if (stage === "all" || rowStage === stage) matching.push(row.id);
  }

  const pageIds = matching.slice(offset, offset + limit);
  const fullRows = pageIds.length ? await db.select().from(schema.contents).where(inArray(schema.contents.id, pageIds)) : [];
  const byId = new Map(fullRows.map((row) => [row.id, row]));
  const contents = pageIds.flatMap((id) => {
    const row = byId.get(id);
    return row ? [{ ...row, ...getWorkflowProgress(row, outputsByContent.get(id) || []) }] : [];
  });

  return {
    contents,
    counts,
    total: matching.length,
    nextOffset: offset + contents.length,
    hasMore: offset + contents.length < matching.length,
  };
}
