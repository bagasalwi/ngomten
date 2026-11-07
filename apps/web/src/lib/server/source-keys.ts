import { createHash } from "node:crypto";
import { articleLink, parseVideoLink } from "@mokusocial/shared";

/**
 * The source key a link would get as a content (contents.source_key): "x:<status id>",
 * "tiktok:<id>", … for posts and videos, "article:<sha256>" for a web article; null for anything
 * else. Used to look a link up before creating it (?source=<url>, the batch endpoint).
 */
export function sourceKeyForUrl(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) return null;
  const video = parseVideoLink(url.trim());
  if (video) return video.sourceKey;
  const article = articleLink(url.trim());
  return article ? `article:${createHash("sha256").update(article).digest("hex")}` : null;
}

/** ?sourceKey= (repeatable, comma-separated) and ?source=<url> as source keys; undefined = no filter. */
export function sourceKeysFromQuery(params: URLSearchParams): string[] | undefined {
  const keys = params.getAll("sourceKey").flatMap((value) => value.split(",")).map((value) => value.trim()).filter(Boolean);
  for (const url of params.getAll("source")) {
    const key = sourceKeyForUrl(url);
    // A link that can never be a content matches nothing (not everything).
    keys.push(key ?? "\u0000none");
  }
  return keys.length ? [...new Set(keys)] : undefined;
}
