import type { StatusTone } from "$lib/components/StatusBadge.svelte";
import { jobLabel, jobStatus } from "./job-labels";

/** One process of the server, as Antrean proses gets it. */
export interface JobRow {
  id: string; type: string; status: string; attempt: number; maxAttempt: number; error: string | null;
  createdAt: string | Date; completedAt: string | Date | null;
  /** The content it works for: null when there is none (Cek sumber otomatis); without a title it is gone. */
  contentId: string | null; title: string | null; workspace: string | null;
  /** The design it renders or the post it sends ("" for the rest): the same work for the same target is done again, not twice. */
  target: string;
}

/** Everything the server did for one content (or one kind of work without a content). */
export interface JobGroup {
  key: string; title: string; workspace: string | null;
  /** In the order they ran. */
  steps: JobRow[];
  latest: JobRow;
  /** Failures nothing has made up for since. */
  failed: JobRow[];
  state: { label: string; tone: StatusTone };
}

/** `jobs` newest first; the content something happened to last stands first. */
export function groupJobs(jobs: JobRow[]): JobGroup[] {
  const groups = new Map<string, JobRow[]>();
  for (const job of jobs) {
    const key = job.contentId ? `content:${job.contentId}` : `type:${job.type}`;
    groups.set(key, [...(groups.get(key) ?? []), job]);
  }
  return [...groups].map(([key, rows]) => {
    // Newest first, so the first of a kind and target is how that work stands now.
    const now = [...new Map([...rows].reverse().map((job) => [`${job.type}:${job.target}`, job])).values()];
    const failed = now.filter((job) => job.status === "failed");
    const status = failed.length ? "failed" : now.some((job) => job.status === "running" || job.status === "locked") ? "running" : now.some((job) => job.status === "pending") ? "pending" : rows[0].status;
    return {
      key, latest: rows[0], steps: [...rows].reverse(), failed, state: jobStatus(status), workspace: rows.find((job) => job.workspace)?.workspace ?? null,
      title: rows.find((job) => job.title)?.title ?? (rows[0].contentId ? "Konten yang sudah dihapus" : jobLabel(rows[0].type)),
    };
  });
}
