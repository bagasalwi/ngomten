// By path: this file runs in the browser too, and the shared index also holds server-only modules.
import { cleanHeadline } from "@ngomten/shared/src/content-title";
import { normalizeCaptionText } from "./render";

/**
 * The bold parts of a title (**…**). A caption's own text is plain, so `headline` never has marks;
 * `headlineMarked` keeps the same words with the parts the AI made bold, for the design. Pure.
 */
const MARK = "**";

/** A written title with its bold parts, or "" when it has none worth keeping: no marks, one left open, or all of it bold. */
export function markedHeadline(written: unknown): string {
  if (typeof written !== "string" || !written.includes(MARK)) return "";
  // Marks come in pairs, so every second part is bold and the number of parts is odd.
  const parts = written.replace(/^\s*#+\s*/, "").trim().split(MARK);
  if (parts.length % 2 === 0) return "";
  let title = "", gap = false, bold = 0, plain = 0;
  parts.forEach((part, index) => {
    // The caption's own spelling (no long dashes, no single stars); spaces stand outside the marks.
    const text = normalizeCaptionText(part.replace(/\s+/g, " "));
    gap ||= /^\s/.test(part);
    if (text) {
      const marked = index % 2 === 1;
      if (marked) bold++; else plain++;
      title += `${title && gap ? " " : ""}${marked ? `${MARK}${text}${MARK}` : text}`;
      gap = false;
    }
    gap ||= /\s$/.test(part);
  });
  return bold && plain ? title : "";
}

/** The title a design starts with: the marked one while its words are still the caption's, else the plain one. */
export function designHeadline(caption: { headline?: unknown; headlineMarked?: unknown } | null | undefined): string {
  const headline = typeof caption?.headline === "string" ? caption.headline : "";
  const marked = typeof caption?.headlineMarked === "string" ? caption.headlineMarked : "";
  return marked && cleanHeadline(marked) === cleanHeadline(headline) ? marked : headline;
}
