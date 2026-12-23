/**
 * Setelah tayang (Akun publikasi): what a workspace has done by itself once a content is live on
 * Instagram or Facebook: its rendered files and source videos deleted, and the content moved to
 * Arsip. Both start switched off. Kept in workspace_prefs.
 *
 * Each switch remembers since when it is on: only posts that go out after that count, so turning
 * it on never touches what was published before.
 */
export const AFTER_PUBLISH_DELAYS = [0, 1, 3, 7] as const;
export type AfterPublishDelay = (typeof AFTER_PUBLISH_DELAYS)[number];
export type TidyAction = "files" | "archive";
export interface AfterPublish {
  /** ISO time the switch was turned on; null = off. */
  deleteFilesSince: string | null;
  archiveSince: string | null;
  /** Days after the last post went out; 0 = right away. */
  delayDays: AfterPublishDelay;
}
export const DEFAULT_AFTER_PUBLISH: AfterPublish = { deleteFilesSince: null, archiveSince: null, delayDays: 1 };

const DAY = 86_400_000;
/** A failed or unclear post keeps a content as it is for this long: Coba lagi needs its files. */
export const TROUBLE_DAYS = 14;
const LIVE = ["published", "success", "posted"];
const TROUBLE = ["failed", "needs_action"];
/** Only these platforms start it; a TikTok post never does. */
export const TIDY_PLATFORMS = ["instagram", "facebook"];

const object = (value: unknown): Record<string, any> => {
  if (typeof value === "string") { try { return object(JSON.parse(value)); } catch { return {}; } }
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, any>) : {};
};
const isoOrNull = (value: unknown) => (typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null);

export function readAfterPublish(raw: unknown): AfterPublish {
  const value = object(raw);
  return {
    deleteFilesSince: isoOrNull(value.deleteFilesSince), archiveSince: isoOrNull(value.archiveSince),
    delayDays: AFTER_PUBLISH_DELAYS.includes(value.delayDays) ? value.delayDays : DEFAULT_AFTER_PUBLISH.delayDays,
  };
}

/** A change from the settings card: { deleteFiles?, archive?, delayDays? }. A switch already on keeps its start. */
export function changeAfterPublish(current: AfterPublish, change: unknown, now = new Date()): { value: AfterPublish } | { error: string } {
  if (!change || typeof change !== "object" || Array.isArray(change)) return { error: "afterPublish harus berupa objek." };
  const { deleteFiles, archive, delayDays } = change as Record<string, unknown>;
  for (const flag of [deleteFiles, archive]) if (flag !== undefined && typeof flag !== "boolean") return { error: "afterPublish: deleteFiles dan archive harus true atau false." };
  if (delayDays !== undefined && !AFTER_PUBLISH_DELAYS.includes(delayDays as AfterPublishDelay)) return { error: `afterPublish: delayDays harus ${AFTER_PUBLISH_DELAYS.join(", ")}.` };
  const since = (flag: unknown, kept: string | null) => (flag === undefined ? kept : flag ? kept ?? now.toISOString() : null);
  return { value: { deleteFilesSince: since(deleteFiles, current.deleteFilesSince), archiveSince: since(archive, current.archiveSince), delayDays: (delayDays as AfterPublishDelay | undefined) ?? current.delayDays } };
}

export interface TidyPublication {
  id: string; platform: string; status: string; postId: string | null; socialAccountId: string | null; outputId: string | null;
  publishedAt: Date | string | null; updatedAt: Date | string | null; options?: unknown; settings?: unknown;
}
export interface TidyInput {
  /** Every publication of the content, whatever its platform or status. */
  publications: TidyPublication[];
  outputs: Array<{ id: string; status: string | null }>;
  /** Finished renders of its outputs. */
  renders: Array<{ outputId: string | null; completedAt: Date | string | null }>;
  /** Publications whose job is waiting or running now (a Story may still be made from the file). */
  running?: Set<string>;
  now: Date;
  delayDays: number;
}
const ms = (value: Date | string | null | undefined) => (value ? new Date(value).getTime() : 0);
const isLive = (row: TidyPublication) => LIVE.includes(row.status.toLowerCase());

/**
 * The posts that start an action for their content: live on Instagram or Facebook since the switch
 * was turned on, sent by Ngomten (not marked by hand), more than a Story, and not handled before.
 */
export function tidyTriggers(publications: TidyPublication[], action: TidyAction, since: string | Date): TidyPublication[] {
  const start = ms(since);
  return publications.filter((row) => TIDY_PLATFORMS.includes(row.platform) && isLive(row) && row.postId && row.socialAccountId
    && object(row.options).kind !== "story" && object(row.settings).manual !== true
    && ms(row.publishedAt) >= start && !object(object(row.settings).tidied)[action]);
}

/** Why a content has to be left as it is for now; null when nothing needs its files any more. */
export function tidyHold({ publications, outputs, renders, running, now, delayDays }: TidyInput): "waiting" | "trouble" | "unposted" | "newer-render" | "delay" | null {
  const others = publications.filter((row) => !isLive(row) && row.status.toLowerCase() !== "cancelled");
  if (others.some((row) => !TROUBLE.includes(row.status.toLowerCase())) || publications.some((row) => running?.has(row.id))) return "waiting";
  if (others.some((row) => ms(row.updatedAt) >= now.getTime() - TROUBLE_DAYS * DAY)) return "trouble";
  const live = publications.filter(isLive);
  const posted = new Set(live.map((row) => row.outputId));
  // A second design that is rendered but was never posted still has a use for its file and the video.
  if (outputs.some((output) => ["rendered", "rendering"].includes(output.status || "") && !posted.has(output.id))) return "unposted";
  const lastOf = (outputId: string | null) => Math.max(0, ...live.filter((row) => row.outputId === outputId).map((row) => ms(row.publishedAt)));
  if (renders.some((render) => posted.has(render.outputId) && ms(render.completedAt) > lastOf(render.outputId))) return "newer-render";
  const last = Math.max(0, ...live.map((row) => ms(row.publishedAt)));
  return now.getTime() < last + delayDays * DAY ? "delay" : null;
}
