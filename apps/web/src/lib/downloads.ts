/**
 * Download in the words the UI uses (client-safe; the server records them in
 * `$lib/server/content-downloads`): the editor's and Konten's "Di-download 7 Nov 14.20 oleh @bagas"
 * badge, and whether the downloaded file is still what the output would render now.
 */
import { formatPublicationTime } from "./publication-summary";

/** manual: Tandai sudah di-download (taken before downloads were recorded, or outside Ngomten). */
export const DOWNLOAD_CHANNELS = ["web", "share", "api", "manual"] as const;
export type DownloadChannel = (typeof DOWNLOAD_CHANNELS)[number];
export const DOWNLOAD_KINDS = ["video", "cover", "carousel", "image"] as const;
export type DownloadKind = (typeof DOWNLOAD_KINDS)[number];
export const isDownloadChannel = (value: unknown): value is DownloadChannel => DOWNLOAD_CHANNELS.includes(value as DownloadChannel);

/** A download as the API returns it (GET /api/content/<id> → downloads[]). */
export interface DownloadEntry {
  id: string;
  contentId: string;
  outputId: string | null;
  renderId: string | null;
  userId: string | null;
  /** The person's name and username, or the API token's name for an agent. */
  by: { name: string; username: string | null; token: string | null };
  channel: DownloadChannel;
  kind: DownloadKind;
  note: string | null;
  downloadedAt: string | Date;
  /** current: the output still has this render and was not edited since; else what changed. */
  freshness: DownloadFreshness;
}

/**
 * current: the file is what the output renders now. edited: the design changed after the render
 * (the output is no longer "rendered"). rerendered: a newer render replaced the downloaded one.
 * unknown: the output is gone.
 */
export type DownloadFreshness = "current" | "edited" | "rerendered" | "unknown";

export interface OutputRenderLike {
  id: string;
  status: string | null;
  activeRenderId: string | null;
}

export function downloadFreshness(download: { outputId: string | null; renderId: string | null }, outputs: OutputRenderLike[]): DownloadFreshness {
  const output = outputs.find((row) => row.id === download.outputId);
  if (!output) return "unknown";
  if (download.renderId && output.activeRenderId && download.renderId !== output.activeRenderId) return "rerendered";
  if (output.status !== "rendered") return "edited";
  return "current";
}

/** "@bagas", or the name, or the token ("token OpenBot"). */
export function downloaderLabel(by: DownloadEntry["by"]): string {
  if (by.token) return `token ${by.token}`;
  return by.username ? `@${by.username}` : by.name || "seseorang";
}

/** "Di-download 7 Nov 14.20 oleh @bagas" (WIB); "Ditandai di-download …" for Tandai sudah di-download. */
export function downloadLabel(download: Pick<DownloadEntry, "by" | "downloadedAt"> & { channel?: string }, now = new Date()): string {
  return `${download.channel === "manual" ? "Ditandai di-download" : "Di-download"} ${formatPublicationTime(download.downloadedAt, now)} oleh ${downloaderLabel(download.by)}`;
}

/** Why the downloaded file differs, for the editor's warning. */
export function freshnessMessage(freshness: DownloadFreshness): string {
  if (freshness === "rerendered") return "Desain ini sudah dirender ulang setelah di-download.";
  if (freshness === "edited") return "Desainnya sudah diubah setelah di-download.";
  return "";
}

export const CHANNEL_LABEL: Record<DownloadChannel, string> = { web: "Download", share: "Simpan / Bagikan", api: "API", manual: "Ditandai manual" };
export const KIND_LABEL: Record<DownloadKind, string> = { video: "Video", cover: "Cover", carousel: "Carousel", image: "Gambar" };

/** The newest download per output (downloads come newest first). */
export function latestDownloadByOutput<T extends { outputId: string | null }>(downloads: T[]): Map<string, T> {
  const latest = new Map<string, T>();
  for (const download of downloads) if (download.outputId && !latest.has(download.outputId)) latest.set(download.outputId, download);
  return latest;
}
