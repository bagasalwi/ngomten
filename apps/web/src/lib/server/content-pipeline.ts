import { pipelineStage, PUBLISHED_STATUSES, FAILURE_LABEL, type PipelineFailure, type PipelineStage } from "../pipeline";

/**
 * pipelineStage for one content from what GET /api/content/<id> already loaded, plus the
 * failure's message (the audit entry the worker wrote) and the curated mark.
 */
export function contentPipeline(input: {
  content: { contentStatus: string | null; sourceType: string | null; curatedAt: Date | string | null; curatedBy?: string | null };
  outputs: Array<{ status: string | null }>;
  captions: unknown[];
  publications: Array<{ status: string | null }>;
  downloads: unknown[];
  auditLogs: Array<{ eventType: string; details?: unknown }>;
}): { pipelineStage: PipelineStage; failureReason: PipelineFailure | null; failureMessage: string | null; curated: boolean } {
  const { stage, failureReason } = pipelineStage({
    contentStatus: input.content.contentStatus,
    sourceType: input.content.sourceType,
    hasCaption: input.captions.length > 0,
    curatedAt: input.content.curatedAt,
    outputCount: input.outputs.length,
    renderedCount: input.outputs.filter((output) => output.status === "rendered").length,
    renderFailed: input.outputs.some((output) => output.status === "failed"),
    downloaded: input.downloads.length > 0,
    published: input.publications.some((row) => PUBLISHED_STATUSES.includes(String(row.status || "").toLowerCase())),
  });
  const event = failureReason === "ingest_failed" ? "content.import_failed" : failureReason === "processing_failed" ? "content.processing_failed" : failureReason === "caption_failed" ? "content.caption_failed" : null;
  const raw = event ? input.auditLogs.find((entry) => entry.eventType === event)?.details : undefined;
  // MariaDB returns JSON columns as text.
  const details = (typeof raw === "string" ? (() => { try { return JSON.parse(raw); } catch { return undefined; } })() : raw) as Record<string, unknown> | undefined;
  const failureMessage = failureReason ? (typeof details?.message === "string" && details.message) || FAILURE_LABEL[failureReason] : null;
  return { pipelineStage: stage, failureReason, failureMessage, curated: Boolean(input.content.curatedAt) };
}
