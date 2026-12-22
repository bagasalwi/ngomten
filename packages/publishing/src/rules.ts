import type { ServicePublishResult } from "./service";

/** "facebook" is the Page linked to a workspace's Instagram account (Meta token only). */
export type SocialPlatform = "instagram" | "facebook" | "tiktok";
export type AccountStatus = "active" | "needs_login" | "restricted" | "disconnected";
export type TargetStatus = "queued" | "processing" | "published" | "failed" | "needs_action" | "cancelled";

export const TARGET_STATUSES: TargetStatus[] = ["queued", "processing", "published", "failed", "needs_action", "cancelled"];
export const SOCIAL_PLATFORMS: SocialPlatform[] = ["instagram", "facebook", "tiktok"];
/** The platform names people read. */
export const SOCIAL_PLATFORM_NAME: Record<SocialPlatform, string> = { instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok" };
/** Automatic attempts of one target (TikTok retryable errors; Instagram and Facebook only when nothing was sent). */
export const MAX_TARGET_ATTEMPTS = 3;

export interface Decision {
  target: TargetStatus;
  /** Set when the account itself must change (needs a new login, or is restricted). */
  account?: AccountStatus;
  /** Queue another attempt at this time (target stays "queued"). */
  retryAt?: Date;
  message: string;
}

/**
 * What one publish attempt means.
 * - published → done.
 * - account → the account needs a login or is restricted: nothing was posted; the target waits for
 *   a person (needs_action) and the account shows the reason.
 * - uncertain → it may be online already: never retried automatically (no double post).
 * - failed → not posted; TikTok retries only errors autotok marks retryable, Instagram never.
 */
export function decide(platform: SocialPlatform, result: ServicePublishResult, attempt: number, now = new Date()): Decision {
  const message = result.message || "";
  if (result.outcome === "published") return { target: "published", message: "" };
  if (result.outcome === "account") {
    return { target: "needs_action", account: result.accountStatus === "restricted" ? "restricted" : "needs_login", message };
  }
  if (result.outcome === "uncertain") return { target: "needs_action", message };
  const retryable = platform === "tiktok" && result.retryable === true;
  if ((result.outcome === "retry" || retryable) && attempt < MAX_TARGET_ATTEMPTS) {
    return { target: "queued", retryAt: new Date(now.getTime() + backoffMs(attempt)), message };
  }
  return { target: "failed", message };
}

/** 1, 4, 9 … minutes. */
export const backoffMs = (attempt: number) => Math.max(1, attempt) ** 2 * 60_000;

export interface ThrottleInput {
  now: Date;
  lastPublishedAt: Date | null;
  /** Publishes of this account in the last hour. */
  recentCount: number;
  /** Oldest publish within the last hour (to know when a slot frees up). */
  oldestRecentAt: Date | null;
  minGapSeconds: number;
  maxPerHour: number;
}

/** Milliseconds this account must still wait before its next publish (0 = go). */
export function throttleWait(input: ThrottleInput): number {
  const gap = input.lastPublishedAt ? input.lastPublishedAt.getTime() + input.minGapSeconds * 1000 - input.now.getTime() : 0;
  const hourly = input.maxPerHour > 0 && input.recentCount >= input.maxPerHour && input.oldestRecentAt
    ? input.oldestRecentAt.getTime() + 3_600_000 - input.now.getTime()
    : 0;
  return Math.max(0, gap, hourly);
}

export function throttleConfig(env: Record<string, string | undefined> = process.env) {
  const number = (value: string | undefined, fallback: number) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
  };
  return { minGapSeconds: number(env.SOCIAL_MIN_GAP_SECONDS, 120), maxPerHour: number(env.SOCIAL_MAX_PER_HOUR, 6) };
}

export const ACCOUNT_STATUS_LABEL: Record<AccountStatus, string> = {
  active: "Terhubung",
  needs_login: "Perlu login ulang",
  restricted: "Dibatasi sementara",
  disconnected: "Terputus",
};

export const TARGET_STATUS_LABEL: Record<TargetStatus, string> = {
  queued: "Dalam antrean",
  processing: "Sedang diunggah",
  published: "Tayang",
  failed: "Gagal",
  needs_action: "Perlu dicek",
  cancelled: "Dibatalkan",
};
