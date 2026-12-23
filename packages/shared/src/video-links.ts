import { createHash } from "node:crypto";

export type VideoPlatform = "x" | "youtube" | "tiktok" | "facebook";

export interface VideoLink {
  platform: VideoPlatform;
  url: string;
  externalId?: string;
  sourceKey: string;
}

const hosts: Record<VideoPlatform, Set<string>> = {
  x: new Set(["x.com", "www.x.com", "twitter.com", "www.twitter.com", "mobile.twitter.com"]),
  youtube: new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtu.be"]),
  tiktok: new Set(["tiktok.com", "www.tiktok.com", "m.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"]),
  facebook: new Set(["facebook.com", "www.facebook.com", "m.facebook.com", "web.facebook.com", "fb.watch", "www.fb.watch"]),
};

/** The platforms named in a DISABLED_VIDEO_PLATFORMS value ("youtube,facebook"). */
export function parseDisabledVideoPlatforms(value: string | undefined): VideoPlatform[] {
  return (value || "").split(",").map((part) => part.trim().toLowerCase()).filter((part): part is VideoPlatform => part in hosts);
}

/**
 * Platforms whose links this server turns off (env DISABLED_VIDEO_PLATFORMS, none by default). A
 * platform that asks a data-centre server to sign in (YouTube: "confirm you're not a bot") fails
 * every download there; editors then upload the video file instead. Empty in the browser.
 */
export const DISABLED_VIDEO_PLATFORMS: readonly VideoPlatform[] = parseDisabledVideoPlatforms(typeof process !== "undefined" ? process.env?.DISABLED_VIDEO_PLATFORMS : undefined);
export const DISABLED_VIDEO_PLATFORM_MESSAGE = "Link dari platform ini dimatikan di server ini, biasanya karena platformnya menolak download dari server. Download videonya, lalu unggah lewat \"Gambar atau video\".";
export const isVideoPlatformDisabled = (link: Pick<VideoLink, "platform"> | null | undefined, disabled: readonly VideoPlatform[] = DISABLED_VIDEO_PLATFORMS) => Boolean(link && disabled.includes(link.platform));

export function parseVideoLink(input: string): VideoLink | null {
  if (typeof input !== "string" || input.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  const platform = (Object.entries(hosts) as Array<[VideoPlatform, Set<string>]>).find(([, names]) => names.has(host))?.[0];
  if (!platform) return null;

  const path = url.pathname.replace(/\/+$/, "") || "/";
  let externalId: string | undefined;
  if (platform === "x") {
    externalId = path.match(/^\/[a-zA-Z0-9_]+\/status\/(\d+)(?:\/video\/\d+)?$/i)?.[1];
    if (!externalId) return null;
  } else if (platform === "youtube") {
    externalId = host.endsWith("youtu.be")
      ? path.match(/^\/([a-zA-Z0-9_-]{11})$/)?.[1]
      : path === "/watch"
        ? url.searchParams.get("v")?.match(/^[a-zA-Z0-9_-]{11}$/)?.[0]
        : path.match(/^\/(?:shorts|live)\/([a-zA-Z0-9_-]{11})$/)?.[1];
    if (!externalId) return null;
  } else if (platform === "tiktok") {
    externalId = path.match(/^\/@[^/]+\/video\/(\d+)$/)?.[1];
    const isShareLink = ["vm.tiktok.com", "vt.tiktok.com"].includes(host)
      ? /^\/[a-zA-Z0-9_-]+$/.test(path)
      : /^\/t\/[a-zA-Z0-9_-]+$/.test(path);
    if (!externalId && !isShareLink) return null;
  } else {
    externalId = path.match(/^\/(?:reel|videos)\/(\d+)$/)?.[1]
      || path.match(/^\/[^/]+\/videos\/(\d+)$/)?.[1]
      || (["/watch", "/video.php"].includes(path) ? url.searchParams.get("v")?.match(/^\d+$/)?.[0] : undefined);
    if (!externalId && !(/^\/share\/(?:v|r)\/[a-zA-Z0-9_-]+$/.test(path) || (host.endsWith("fb.watch") && /^\/[a-zA-Z0-9_-]+$/.test(path)))) return null;
  }

  const canonicalUrl = externalId && platform === "youtube"
    ? `https://www.youtube.com/watch?v=${externalId}`
    : externalId && platform === "x"
      ? `https://x.com${path.replace(/\/video\/\d+$/i, "")}`
      : externalId && platform === "facebook" && ["/watch", "/video.php"].includes(path)
        ? `https://www.facebook.com/watch?v=${externalId}`
        : `https://${host}${path}`;
  const sourceKey = externalId
    ? `${platform}:${externalId}`
    : `${platform}:url:sha256:${createHash("sha256").update(canonicalUrl).digest("hex")}`;
  return { platform, url: canonicalUrl, externalId, sourceKey };
}

/**
 * The media asset id of a second video link imported into a content (`media.import`, Reels
 * Compare's media B): from the content and the canonical link, so the editor finds the asset once
 * the job is done and importing the same link again is a no-op.
 */
export function linkedMediaAssetId(contentId: string, url: string): string {
  return `ast_link_${contentId}_${createHash("sha256").update(url.trim()).digest("hex").slice(0, 16)}`.slice(0, 128);
}
