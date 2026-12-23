/**
 * One post in Publikasi's list: what it is called, when it goes or went out, and one state per
 * platform (a feed post and the Story after it are one platform). Client-safe.
 */
import type { StatusTone } from "./publication-summary";

type When = string | Date | null | undefined;
export interface PostTarget { id: string; platform: string; status: string; postUrl?: string | null; publishedAt?: When; updatedAt?: When; options?: Record<string, any> | null }
export interface PostLike { caption: string; title?: string | null; scheduledAt?: When; createdAt: When; targets: PostTarget[] }

export const TARGET_STATUS: Record<string, { tone: StatusTone; label: string }> = {
  failed: { tone: "danger", label: "Gagal" },
  needs_action: { tone: "warning", label: "Perlu dicek" },
  processing: { tone: "info", label: "Sedang diunggah" },
  queued: { tone: "info", label: "Dalam antrean" },
  published: { tone: "success", label: "Tayang" },
  cancelled: { tone: "neutral", label: "Dibatalkan" },
};
/** The state that asks the most of a person stands for the whole platform. */
const ORDER = Object.keys(TARGET_STATUS);
const time = (value: When) => (value ? new Date(value).getTime() || 0 : 0);

export interface PlatformState { platform: string; status: string; tone: StatusTone; label: string; url: string | null }
export function platformStates(post: PostLike, now = Date.now()): PlatformState[] {
  const platforms = [...new Set(post.targets.map((target) => target.platform))];
  return platforms.map((platform) => {
    const targets = post.targets.filter((target) => target.platform === platform);
    const status = ORDER.find((name) => targets.some((target) => target.status === name)) ?? "queued";
    const waits = status === "queued" && time(post.scheduledAt) > now;
    const feed = targets.find((target) => !target.options?.storyOf) ?? targets[0];
    return { platform, status, ...TARGET_STATUS[status], ...(waits ? { label: "Terjadwal" } : {}), url: feed.postUrl || targets.find((target) => target.postUrl)?.postUrl || null };
  });
}

/** What the row says about time: when it will go out, went out, or was made. */
export function postTime(post: PostLike, now = Date.now()): { kind: "scheduled" | "published" | "created"; at: When } {
  if (post.targets.some((target) => target.status === "queued") && time(post.scheduledAt) > now) return { kind: "scheduled", at: post.scheduledAt };
  const live = post.targets.filter((target) => target.status === "published" && target.publishedAt).sort((a, b) => time(b.publishedAt) - time(a.publishedAt))[0];
  return live ? { kind: "published", at: live.publishedAt } : { kind: "created", at: post.createdAt };
}

/** The content's title; a post made from files goes by the first line of its caption. */
export const postTitle = (post: PostLike) => post.title?.trim() || post.caption.split("\n").map((line) => line.trim()).find(Boolean) || "Tanpa caption";

const LOOK_BACK = 14 * 86_400_000;
/** Something did not go out lately: its details are open from the start. Older trouble is history. */
export const needsLook = (post: PostLike, now = Date.now()) => post.targets.some((target) => (target.status === "failed" || target.status === "needs_action") && now - time(target.updatedAt ?? post.createdAt) < LOOK_BACK);

/** The tabs of the list. Every post is in one of them (a cancelled one only under Semua). */
export const POST_VIEWS = ["all", "scheduled", "trouble", "live"] as const;
export type PostView = (typeof POST_VIEWS)[number];
export const POST_VIEW_LABEL: Record<PostView, string> = { all: "Semua", scheduled: "Terjadwal", trouble: "Perlu dicek", live: "Tayang" };
export const parsePostView = (value: string | null | undefined): PostView => (POST_VIEWS.includes(value as PostView) ? (value as PostView) : "all");
