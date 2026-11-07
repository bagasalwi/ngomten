/**
 * A content's name (contents.title, 0045): null until the AI or a person gives one. Placeholders
 * ("X Post 1234…", "TikTok Video …") are only shown, never stored. Unless a person renamed it
 * (title_locked), the name follows the headline of the content's first output, without the **
 * marks that make words bold in the designs.
 */
import { isPlaceholderHeadline } from "./placeholders";
// Client-safe: no video-links import (it hashes with node:crypto); the id is read from the link here.

const TITLE_MAX = 512;
/** The names link imports used to get ("X Post 1890…"), kept as placeholders only. */
const IMPORT_PLACEHOLDER = /^(X Post|YouTube Video|TikTok Video|Facebook Video) [A-Za-z0-9_-]+$/;

/** A stored name that is really a placeholder (old link imports, the template caption). */
export function isPlaceholderTitle(value: unknown): boolean {
  const title = typeof value === "string" ? value.trim() : "";
  return !title || IMPORT_PLACEHOLDER.test(title) || isPlaceholderHeadline(title);
}

/** One line of plain text from a headline: no ** marks, single spaces, at most 512 characters. */
export function cleanHeadline(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\*\*/g, "").replace(/\s+/g, " ").trim().slice(0, TITLE_MAX).trim();
}

/** The name a headline gives a content, or null when it has none (empty or a sample headline). */
export function titleFromHeadline(value: unknown): string | null {
  const title = cleanHeadline(value);
  return title && !isPlaceholderTitle(title) ? title : null;
}

/** Shown while a content has no name: where it came from ("X Post 1890…", "Video TikTok"). */
export function placeholderTitle(content: { sourceType?: string | null; sourceUrl?: string | null; sourceExternalId?: string | null }): string {
  const label = ({ x: "X Post", youtube: "Video YouTube", tiktok: "Video TikTok", facebook: "Video Facebook", upload: "Unggahan", text: "Teks", manual: "Konten baru" } as Record<string, string>)[content.sourceType || ""] || "Konten";
  const id = content.sourceExternalId || linkId(content.sourceUrl) || "";
  return id && ["x", "youtube", "tiktok", "facebook"].includes(content.sourceType || "") ? `${label} ${id}` : `${label} tanpa judul`;
}

/** The post or video id in a link: /status/<id>, /video/<id>, /reel/<id>, ?v=<id>, youtu.be/<id>, /shorts/<id>. */
function linkId(url: string | null | undefined): string {
  if (!url) return "";
  const match = url.match(/\/status(?:es)?\/(\d+)/) || url.match(/\/(?:video|videos|reel|shorts)\/([\w-]+)/) || url.match(/[?&]v=([\w-]+)/) || url.match(/youtu\.be\/([\w-]+)/);
  return match?.[1] || "";
}

/** The name to show: the stored title, else the placeholder. */
export function displayTitle(content: { title?: string | null; sourceType?: string | null; sourceUrl?: string | null; sourceExternalId?: string | null }): string {
  const title = typeof content.title === "string" ? content.title.trim() : "";
  return title || placeholderTitle(content);
}

/**
 * The headline of an output, as the content's name: config.headline (reels, single images), else
 * the first page's headline or title (carousels keep theirs on the pages).
 */
export function outputHeadline(output: { config?: unknown } | null | undefined, firstSlide?: { content?: unknown } | null): string | null {
  const config = output?.config && typeof output.config === "object" ? (output.config as Record<string, unknown>) : {};
  const fromConfig = titleFromHeadline(config.headline);
  if (fromConfig) return fromConfig;
  const slide = firstSlide?.content && typeof firstSlide.content === "object" ? (firstSlide.content as Record<string, unknown>) : {};
  return titleFromHeadline(slide.headline) ?? titleFromHeadline(slide.title);
}
