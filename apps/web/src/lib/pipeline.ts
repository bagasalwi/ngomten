/**
 * pipelineStage: where a content is in the whole flow, as one value an agent can read
 * (GET /api/content, /api/content/<id>) and filter on (?pipelineStage=). Derived, never stored:
 *
 *   ingesting → awaiting_caption → caption_ready → curated → rendered → downloaded → published
 *   failed (with failureReason) when the source, processing, caption or a render failed.
 *
 * The furthest step reached wins: a published content is "published" even if a later render of
 * another output failed. `buildPipelineStageSql` in `$lib/server/content-list` mirrors this order.
 */
export const PIPELINE_STAGES = ["ingesting", "awaiting_caption", "caption_ready", "curated", "rendered", "downloaded", "published", "failed"] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];
export const isPipelineStage = (value: unknown): value is PipelineStage => PIPELINE_STAGES.includes(value as PipelineStage);

/** failureReason codes: the content's own failure statuses, or "render_failed" for an output. */
export type PipelineFailure = "ingest_failed" | "processing_failed" | "caption_failed" | "render_failed";
export const CONTENT_FAILURES: readonly PipelineFailure[] = ["ingest_failed", "processing_failed", "caption_failed"];
/** Statuses while the worker has not finished preparing the source (draft = still queued). */
export const PREPARING_STATUSES = ["draft", "ingesting", "preparing", "ingested"];
/**
 * The worker is working on the content right now: the first caption is saved before it finishes,
 * so these stay "ingesting" even with a caption (an agent waits instead of editing mid-import).
 */
export const PROCESSING_STATUSES = ["ingesting", "preparing", "ingested"];
export const PUBLISHED_STATUSES = ["published", "success", "posted"];

export interface PipelineInput {
  contentStatus: string | null;
  sourceType: string | null;
  hasCaption: boolean;
  curatedAt: Date | string | null;
  outputCount: number;
  renderedCount: number;
  /** An output whose last render failed. */
  renderFailed: boolean;
  downloaded: boolean;
  published: boolean;
}

export function pipelineStage(input: PipelineInput): { stage: PipelineStage; failureReason: PipelineFailure | null } {
  const status = (input.contentStatus || "draft").toLowerCase();
  if (input.published) return { stage: "published", failureReason: null };
  if (input.downloaded) return { stage: "downloaded", failureReason: null };
  if ((CONTENT_FAILURES as readonly string[]).includes(status)) return { stage: "failed", failureReason: status as PipelineFailure };
  if (PROCESSING_STATUSES.includes(status)) return { stage: "ingesting", failureReason: null };
  const allRendered = input.outputCount > 0 && input.renderedCount === input.outputCount;
  if (input.renderFailed && !allRendered) return { stage: "failed", failureReason: "render_failed" };
  if (allRendered) return { stage: "rendered", failureReason: null };
  if (input.curatedAt) return { stage: "curated", failureReason: null };
  if (input.hasCaption) return { stage: "caption_ready", failureReason: null };
  // Template contents ("manual") have no source to prepare: they wait for a caption at once.
  if (PREPARING_STATUSES.includes(status) && input.sourceType !== "manual") return { stage: "ingesting", failureReason: null };
  return { stage: "awaiting_caption", failureReason: null };
}

export const PIPELINE_STAGE_LABEL: Record<PipelineStage, string> = {
  ingesting: "Menyiapkan sumber",
  awaiting_caption: "Menunggu caption",
  caption_ready: "Caption siap",
  curated: "Final",
  rendered: "Dirender",
  downloaded: "Di-download",
  published: "Tayang",
  failed: "Gagal",
};

export const FAILURE_LABEL: Record<PipelineFailure, string> = {
  ingest_failed: "Sumber gagal diimpor",
  processing_failed: "Pemrosesan gagal",
  caption_failed: "Caption AI gagal",
  render_failed: "Render gagal",
};
