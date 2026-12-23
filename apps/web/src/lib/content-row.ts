/**
 * One content in a list, in one status and at most one button (Konten's rows and cards).
 *
 * The status is the furthest thing that happened, or what stands in the way: live, waiting to go
 * live, failed, files gone, else the stage. The button is there only while something is left to do:
 * Render, or Download of a file nobody took yet. A post that is out has neither.
 */
import { FAILURE_LABEL, type PipelineFailure } from "./pipeline";
import { formatPublicationTime, PLATFORM_NAME, PLATFORM_SHORT, publicationState, type PublicationSummary, type StatusTone } from "./publication-summary";
import type { DownloadFreshness } from "./downloads";
import { workflowStageLabel, type WorkflowStage } from "./workflow";

export interface ContentRow {
  stage: string;
  pipelineStage?: string | null;
  failureReason?: string | null;
  isProcessing?: boolean;
  sourceType?: string | null;
  outputCount?: number;
  renderedCount?: number;
  mediaPurgedAt?: string | Date | null;
  publication?: PublicationSummary | null;
  downloads?: Array<{ stale?: boolean }>;
  downloaded?: { freshness: DownloadFreshness; channel?: string | null } | null;
}

/**
 * `detail` stands beside the badge ("Facebook, Instagram"), `short` in its place where a phone has no
 * room ("FB, IG"), `title` says everything on hover. `attention`: the detail is a warning.
 */
export interface RowStatus { tone: StatusTone; label: string; detail: string; short?: string; title?: string; attention?: boolean }

const STAGE_TONE: Record<string, StatusTone> = { draft: "neutral", generated: "info", rendered: "success" };
const outdated = (freshness: DownloadFreshness) => freshness === "edited" || freshness === "rerendered";

/** Its files are gone and nothing rendered is left: it has to be made again (Buat ulang) before a render. */
export const withoutFiles = (row: Pick<ContentRow, "mediaPurgedAt" | "stage">) => Boolean(row.mediaPurgedAt) && row.stage === "generated";

export function rowStatus(row: ContentRow, { rendering = false, now = new Date(), timeZone }: { rendering?: boolean; now?: Date; timeZone?: string } = {}): RowStatus {
  if (rendering) return { tone: "info", label: "Merender…", detail: "" };
  const summary = row.publication, post = publicationState(summary, now, timeZone);
  if (summary?.published) {
    const names = (table: Record<string, string>) => summary.platforms.map((platform) => `${table[platform] ?? platform}${summary.manual.includes(platform) ? " (manual)" : ""}`).join(", ");
    return { tone: "success", label: "Tayang", detail: names(PLATFORM_NAME), short: names(PLATFORM_SHORT), title: `Tayang di ${post!.detail}` };
  }
  if (summary?.scheduled) {
    const where = summary.nextScheduledPlatform ? PLATFORM_NAME[summary.nextScheduledPlatform] ?? summary.nextScheduledPlatform : "";
    const at = summary.nextScheduledAt ? formatPublicationTime(summary.nextScheduledAt, now, { timeZone }) : "";
    return { tone: "info", label: "Terjadwal", detail: [at, where].filter(Boolean).join(" · ") || post!.detail, short: at || post!.detail };
  }
  if (row.pipelineStage === "failed" && row.failureReason) return { tone: "danger", label: FAILURE_LABEL[row.failureReason as PipelineFailure] ?? "Gagal", detail: "" };
  if (post) return { tone: "danger", label: "Gagal tayang", detail: post.detail };
  const taken = row.downloaded ? (outdated(row.downloaded.freshness) ? { detail: "versi lama di-download", attention: true } : { detail: row.downloaded.channel === "manual" ? "ditandai di-download" : "sudah di-download" }) : { detail: "" };
  if (withoutFiles(row)) return { tone: "warning", label: "File dihapus", ...taken, attention: false };
  const several = Number(row.outputCount) > 1 && row.stage === "generated" ? `${row.renderedCount ?? 0} dari ${row.outputCount} dirender` : "";
  return {
    tone: STAGE_TONE[row.stage] ?? "neutral",
    label: workflowStageLabel[row.stage as WorkflowStage] ?? row.stage,
    ...taken,
    ...(taken.detail ? {} : { detail: row.stage === "draft" && row.isProcessing ? "sedang disiapkan" : several }),
  };
}

export type RowAction = "download" | "render" | null;
export function rowAction(row: ContentRow): RowAction {
  if (row.publication?.published || row.publication?.scheduled) return null;
  if (row.stage === "generated") return Number(row.outputCount) > 0 && !withoutFiles(row) ? "render" : null;
  if (row.stage === "rendered" && row.downloads?.length) return !row.downloaded || outdated(row.downloaded.freshness) ? "download" : null;
  return null;
}

const SOURCE: Record<string, string> = {
  x: "Dari X", twitter: "Dari X", youtube: "Dari YouTube", tiktok: "Dari TikTok", facebook: "Dari Facebook", instagram: "Dari Instagram",
  article: "Dari artikel", web: "Dari artikel", rss: "Dari artikel", upload: "Unggahan", text: "Dari teks", manual: "Dari template", template: "Dari template",
};
/** "Dari X": where a content started. */
export const sourceLabel = (sourceType: string | null | undefined) => SOURCE[String(sourceType || "").toLowerCase()] ?? (sourceType ? `Dari ${sourceType}` : "Tanpa sumber");
