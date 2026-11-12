/**
 * "Cari gambar" (12 Nov 2026): pictures found on the web for a page of a design, and the credit
 * they leave in the caption ("Sumber gambar: CBR" among the Hak cipta lines).
 *
 * The search engine (Tavily) answers with its own picks, each with what its AI sees in the
 * picture, and with the pictures of every page it read. The picker shows them, the person picks
 * one, the server downloads it into the content's images with where it came from, and the caption
 * follows the pictures a design uses. Pure: the picker and the server both read it.
 */
import { siteNameFromUrl } from "./site-name";
import { uniqueSites } from "./image-credit";

export * from "./image-credit";
export * from "./image-size";

export interface FoundImage {
  id: string;
  /** The picture's address (the largest version its host is known to serve). */
  url: string;
  /** What the search engine's AI sees in it ("" when it did not say). */
  description: string;
  /** The page it was found on, when the answer names it. */
  pageUrl: string | null;
  pageTitle: string;
  /** The site the caption credits, named as the Sumber credit names sites ("CBR", "Screen Rant"). */
  site: string;
  /**
   * The address as the search engine gave it, when `url` is a guess at the original behind a
   * resized copy ("cover-600x910.jpg" → "cover.jpg"): shown instead when the guess does not load.
   */
  fallbackUrl?: string;
}

/** Where an image of a content came from (kept on the asset: `metadata.source`). */
export interface ImageSource {
  url: string;
  site: string;
  pageUrl: string | null;
  title: string;
}

export const IMAGE_SEARCH_LIMIT = 24;
export const IMAGE_QUERY_MAX = 200;

/** Hosts that only serve another site's pictures. */
const HOST_SITES: Array<[RegExp, string]> = [
  [/(^|\.)cbrimages\.com$/, "cbr.com"], [/(^|\.)srcdn\.com$/, "screenrant.com"], [/(^|\.)gamerantimages\.com$/, "gamerant.com"],
  [/(^|\.)colliderimages\.com$/, "collider.com"], [/(^|\.)redd\.it$/, "reddit.com"], [/(^|\.)redditmedia\.com$/, "reddit.com"],
  [/(^|\.)wikia\.nocookie\.net$/, "fandom.com"], [/(^|\.)twimg\.com$/, "x.com"], [/(^|\.)pinimg\.com$/, "pinterest.com"],
  [/(^|\.)wikimedia\.org$/, "wikipedia.org"], [/(^|\.)media-amazon\.com$/, "amazon.com"], [/(^|\.)ytimg\.com$/, "youtube.com"],
  [/(^|\.)cdninstagram\.com$/, "instagram.com"], [/(^|\.)fbcdn\.net$/, "facebook.com"],
];
/** Proxy CDNs whose path starts with the site they serve ("i0.wp.com/site.com/…"). */
const PATH_SITE_HOSTS = /^i\d\.wp\.com$/;
/** Subdomains that hold files, not the site ("images.dc.com", "static0.x.com"). */
const ASSET_LABEL = /^(static|images?|img|cdn|media|assets?|files?|uploads?|content|pics?|photos?|i|s|c)\d*$/;
/** Hosts that serve the original when the sizing query is dropped. */
const UNSIZED_HOSTS = /(^|\.)(cbrimages|srcdn|gamerantimages|colliderimages)\.com$|^i\d\.wp\.com$/;
const NOT_A_PICTURE = /\.(svg|gif|ico)$/i;
const FURNITURE = /(^|[\/_.-])(logo|icon|avatar|sprite|favicon|placeholder|emoji|badge|spinner|loading|pixel|blank)s?([\/_.-]|$)/i;

function parseUrl(value: unknown): URL | null {
  if (typeof value !== "string" || !value.trim() || value.length > 2048) return null;
  try {
    const url = new URL(value.trim());
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") && !url.username && !url.password ? url : null;
  } catch { return null; }
}

/** The site a picture is credited to: its page's site, else the site behind the picture's host. */
export function imageSiteName(imageUrl: unknown, pageUrl?: unknown): string {
  const page = parseUrl(pageUrl);
  if (page) return siteNameFromUrl(page.toString());
  const url = parseUrl(imageUrl);
  if (!url) return "";
  const host = url.hostname.toLowerCase();
  if (PATH_SITE_HOSTS.test(host)) {
    const inner = url.pathname.split("/").filter(Boolean)[0] ?? "";
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(inner)) return siteNameFromUrl(`https://${inner}/`);
  }
  const known = HOST_SITES.find(([pattern]) => pattern.test(host));
  if (known) return siteNameFromUrl(`https://${known[1]}/`);
  const labels = host.split(".");
  while (labels.length > 2 && ASSET_LABEL.test(labels[0])) labels.shift();
  return siteNameFromUrl(`https://${labels.join(".")}/`);
}

/**
 * The picture's address as its host serves the original, where the host is known to: without the
 * sizing query (CBR, Screen Rant, the WordPress proxy), Wikipedia's file behind a thumbnail, a
 * Fandom wiki's file without the scaling part of its path. Any other address is returned as it is.
 */
export function fullSizeImageUrl(value: string): string {
  const url = parseUrl(value);
  if (!url) return value;
  const host = url.hostname.toLowerCase();
  if (host === "upload.wikimedia.org") {
    // /wikipedia/en/thumb/a/ab/File.jpg/250px-File.jpg → /wikipedia/en/a/ab/File.jpg
    const thumb = /^(\/wikipedia\/[^/]+)\/thumb(\/[0-9a-f]\/[0-9a-f]{2}\/[^/]+)\/[^/]+$/.exec(url.pathname);
    if (!thumb) return value;
    url.pathname = `${thumb[1]}${thumb[2]}`;
    return url.toString();
  }
  if (/(^|\.)wikia\.nocookie\.net$/.test(host)) {
    const path = url.pathname.replace(/(\/revision\/latest)\/(?:scale-to-(?:width|height)(?:-down)?|thumbnail-down|zoom-crop|smart|top-crop|window-crop|fixed-aspect-ratio(?:-down)?)\/.*$/, "$1");
    if (path === url.pathname) return value;
    url.pathname = path;
    return url.toString();
  }
  if (!url.search || !UNSIZED_HOSTS.test(host)) return value;
  url.search = "";
  return url.toString();
}

/** "…/cover-600x910.jpg": a site's resized copy; the original is the same name without the size. */
const RESIZED_COPY = /-\d{2,4}x\d{2,4}(\.(?:jpe?g|png|webp))$/i;

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

/**
 * The pictures in a Tavily answer (`include_images` with descriptions): its own picks first (they
 * are the ones its AI described), then the scored pictures of each page it read, best first.
 * Logos, avatars and other page furniture, GIFs and SVGs, and repeats are left out.
 */
export function parseImageSearchResponse(body: unknown, limit = IMAGE_SEARCH_LIMIT): FoundImage[] {
  const answer = (body && typeof body === "object" ? body : {}) as Record<string, any>;
  const results: any[] = Array.isArray(answer.results) ? answer.results : [];
  const pageByTitle = new Map<string, string>();
  for (const result of results) {
    const title = clean(result?.title, 300).toLowerCase();
    if (title && parseUrl(result?.url) && !pageByTitle.has(title)) pageByTitle.set(title, String(result.url));
  }
  const found: FoundImage[] = [];
  const seen = new Set<string>();
  const add = (raw: unknown, page: { url: string | null; title: string }, description: unknown) => {
    const parsed = parseUrl(raw);
    if (!parsed || found.length >= limit) return;
    if (NOT_A_PICTURE.test(parsed.pathname) || FURNITURE.test(parsed.pathname)) return;
    const key = `${parsed.hostname.toLowerCase()}${parsed.pathname}`;
    if (seen.has(key)) return;
    seen.add(key);
    const given = fullSizeImageUrl(parsed.toString());
    // A resized copy is offered as its original; the copy stays to fall back on (the guess may not exist).
    const original = RESIZED_COPY.test(parsed.pathname) ? given.replace(RESIZED_COPY, "$1") : given;
    found.push({
      id: `img_${found.length + 1}`, url: original, description: clean(description, 300), pageUrl: page.url, pageTitle: page.title, site: imageSiteName(given, page.url),
      ...(original !== given ? { fallbackUrl: given } : {}),
    });
  };
  for (const pick of Array.isArray(answer.images) ? answer.images : []) {
    const item = typeof pick === "string" ? { url: pick } : pick && typeof pick === "object" ? pick : {};
    const title = clean(item.title, 300);
    add(item.url, { url: pageByTitle.get(title.toLowerCase()) ?? null, title }, item.description);
  }
  const scored: Array<{ url: unknown; description: unknown; score: number; page: { url: string; title: string } }> = [];
  for (const result of results) {
    if (!parseUrl(result?.url)) continue;
    for (const image of Array.isArray(result?.images) ? result.images : []) {
      // A page's unscored pictures are its furniture (logo, share buttons).
      if (image && typeof image === "object" && typeof image.score === "number" && image.score > 0) {
        scored.push({ url: image.url, description: image.description, score: image.score, page: { url: String(result.url), title: clean(result.title, 300) } });
      }
    }
  }
  scored.sort((a, b) => b.score - a.score);
  for (const image of scored) add(image.url, image.page, image.description);
  return found;
}

/**
 * The search words when the AI cannot be asked: the work the page's Via line names ("Comic Batman
 * #134 (published in 2023)" → "Batman #134 2023"), then its title; else the content's name.
 */
export function fallbackImageQuery(material: { title?: string | null; subtitle?: string | null; fallback?: string | null }): string {
  const via = clean(material.subtitle, 200).replace(/^(via|sumber|source)\s*:\s*/i, "").replace(/^comic\s+/i, "").replace(/\(?\bpublished in\s+(\d{4})\)?/i, "$1").replace(/[()]/g, " ");
  const title = clean(material.title, 300).replace(/\*\*/g, "");
  const query = [via, title].map((part) => part.replace(/\s+/g, " ").trim()).filter(Boolean).join(" ") || clean(material.fallback, 300);
  return query.slice(0, IMAGE_QUERY_MAX).trim();
}

// --- Sumber gambar di caption (the lines themselves: ./image-credit, free of every other module) ---

/** Where an asset came from, when it was found on the web. */
export function imageSourceOf(asset: { metadata?: unknown } | null | undefined): ImageSource | null {
  const source = (asset?.metadata as Record<string, any> | null | undefined)?.source;
  if (!source || typeof source !== "object" || !clean(source.site, 80) || !parseUrl(source.url)) return null;
  return { url: String(source.url), site: clean(source.site, 80), pageUrl: parseUrl(source.pageUrl)?.toString() ?? null, title: clean(source.title, 300) };
}

/**
 * The sites of the web pictures a content's designs use, in the order of the assets given.
 * `used` is the designs as text (the outputs' config and the pages' content, as JSON): an image
 * slot holds the asset's id.
 */
export function usedImageSites(assets: ReadonlyArray<{ id: string; metadata?: unknown }>, used: string): string[] {
  return uniqueSites(assets.filter((asset) => asset.id && used.includes(`"${asset.id}"`)).map((asset) => imageSourceOf(asset)?.site ?? ""));
}
