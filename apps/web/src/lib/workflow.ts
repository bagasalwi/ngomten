export type WorkflowStage = "draft" | "generated" | "rendered";

type ContentLike = { contentStatus?: string | null };
type OutputLike = { status?: string | null; config?: Record<string, any> | null };

const draftStatuses = new Set([
  "draft",
  "ingesting",
  "ingested",
  "preparing",
  "ingest_failed",
  "processing_failed",
  "caption_failed",
]);

export function getWorkflowStage(content: ContentLike, outputs: OutputLike[] = []): WorkflowStage {
  if (outputs.length > 0 && outputs.every((output) => output.status === "rendered")) return "rendered";
  if (draftStatuses.has(content.contentStatus || "draft")) return "draft";
  return "generated";
}

export function getWorkflowProgress(content: ContentLike, outputs: OutputLike[] = []) {
  const renderedCount = outputs.filter((output) => output.status === "rendered").length;
  return {
    stage: getWorkflowStage(content, outputs),
    outputCount: outputs.length,
    renderedCount,
    isProcessing: ["ingesting", "preparing", "rendering"].includes(content.contentStatus || ""),
  };
}

/**
 * True only while the worker is actually preparing this content. A manually
 * created content can stay in "draft" forever once it has outputs, so "draft"
 * only counts as processing before any output exists, or while every output
 * is one requested on /content/new and still waiting for the worker.
 */
export function isContentProcessing(content: ContentLike, outputs: OutputLike[] = []): boolean {
  const status = content.contentStatus || "";
  if (getWorkflowStage(content, outputs) === "rendered") return false;
  if (["ingesting", "ingested", "preparing"].includes(status)) return true;
  return status === "draft" && outputs.every((output) => output.config?.requestedAtCreate === true);
}

export type OutputRenderState = "idle" | "rendering" | "rendered" | "stale" | "failed";

/**
 * Editing a rendered output moves it back to "ready" on the server while the
 * previous render asset stays attached. That combination is a stale render:
 * the old file can still be downloaded, but it no longer matches the design.
 */
export function getOutputRenderState(output: (OutputLike & { type?: string | null }) | null | undefined, hasRenderAsset: boolean, isRendering = false): OutputRenderState {
  if (isRendering) return "rendering";
  // Videos render on the worker, so their stored status is authoritative.
  // Carousels render in the browser tab that started them; a stored
  // "rendering" without a live render here means it was interrupted.
  if (output?.status === "rendering" && output?.type !== "carousel") return "rendering";
  if (output?.status === "rendered" && hasRenderAsset) return "rendered";
  if (hasRenderAsset) return "stale";
  if (output?.status === "failed") return "failed";
  return "idle";
}

export const outputStatusLabel: Record<OutputRenderState, string> = {
  idle: "Belum dirender",
  rendering: "Merender",
  rendered: "Siap diunduh",
  stale: "Perlu render ulang",
  failed: "Render gagal",
};

export const workflowStageLabel: Record<WorkflowStage, string> = {
  draft: "Draft",
  generated: "Siap render",
  rendered: "Dirender",
};

/** A render's progress text as a word for the button: "40%", "2 dari 5"; empty while there is no number. */
export const shortProgress = (progress: string): string => progress.match(/\d+%/)?.[0] ?? progress.match(/\d+ dari \d+/)?.[0] ?? "";
