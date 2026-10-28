/**
 * The link in something shared to Mokusocial (the share target's url, text and title, or the
 * clipboard). Apps put it in different places: the X app sends "https://x.com/…?s=46" as text,
 * others "Judul https://…" or the url field. Browser-safe (no node imports).
 */

const LINK = /https?:\/\/[^\s<>"'`]+/i;
/** Links to these hosts are sometimes shared without https:// (copied from an address bar). */
const BARE = /(?:^|[\s(])((?:(?:www|m|mobile|vm|vt|web)\.)?(?:x\.com|twitter\.com|tiktok\.com|facebook\.com|fb\.watch|youtube\.com|youtu\.be)\/[^\s<>"'`]+)/i;
const TRAILING = /[.,;:!?…'"”’»)\]}>]+$/;

/** Trailing punctuation of the sentence is not part of the link; a ")" closing a "(" in the link is. */
function trimLink(value: string): string {
  let link = value;
  while (TRAILING.test(link)) {
    const last = link.at(-1)!;
    if (last === ")" && (link.match(/\(/g)?.length ?? 0) >= (link.match(/\)/g)?.length ?? 0)) break;
    link = link.slice(0, -1);
  }
  return link;
}

function validLink(value: string): string | null {
  if (value.length > 2048) return null;
  try {
    const url = new URL(value);
    if ((url.protocol !== "https:" && url.protocol !== "http:") || !url.hostname.includes(".") || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** The first http(s) link in the values, in order (share target: url, then text, then title). */
export function firstLink(...values: Array<string | null | undefined>): string | null {
  for (const value of values) {
    const match = String(value ?? "").match(LINK);
    const link = match ? validLink(trimLink(match[0])) : null;
    if (link) return link;
  }
  for (const value of values) {
    const match = String(value ?? "").match(BARE);
    const link = match ? validLink(`https://${trimLink(match[1])}`) : null;
    if (link) return link;
  }
  return null;
}
