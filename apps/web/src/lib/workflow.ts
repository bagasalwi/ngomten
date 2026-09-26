export type WorkflowStage = "draft" | "generated" | "rendered";

type ContentLike = { contentStatus?: string | null };
type OutputLike = { status?: string | null };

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

export const workflowStageLabel: Record<WorkflowStage, string> = {
  draft: "Draft",
  generated: "Generated",
  rendered: "Rendered",
};
