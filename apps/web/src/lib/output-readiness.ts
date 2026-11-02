/**
 * Whether an output may be rendered or posted (spec 2 Nov 2026, P0-3): no sample text as if final
 * (the old template caption's "karya ini: …", "© SOURCE / OFFICIAL PRODUCTION COMMITTEE"), a
 * headline where the design shows one, and a written caption to post. Pure: the editor disables
 * Render / Publikasikan with the first reason, the render and post APIs refuse with the same words.
 */
import { readinessIssues, type ReadinessIssue } from "@mokusocial/shared/src/placeholders";
import { isCleanReel, isLayersReel, isMusicLayout, isMusicLyrics, isReelsDesign } from "@mokusocial/template-engine";

export type { ReadinessIssue };

type OutputLike = { type?: string | null; templateId?: string | null; config?: unknown };
type SlideLike = { content?: unknown };

const record = (value: unknown): Record<string, any> => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {});

/** The editorial reels show the headline; music, quote/compare/facts, Kutipan and builder designs have their own text. */
export function outputNeedsHeadline(output: OutputLike): boolean {
  if (output.type !== "video") return false;
  const style = record(output.config).layoutStyle ?? output.templateId;
  return ![isMusicLyrics, isMusicLayout, isReelsDesign, isLayersReel, isCleanReel].some((is) => is(style) || is(output.templateId));
}

/** Before a render: sample text in the design (and its slides), or no headline where it shows one. */
export function renderReadiness(output: OutputLike | null | undefined, slides: SlideLike[] = []): ReadinessIssue[] {
  if (!output) return [];
  const config = record(output.config);
  const issues = readinessIssues({ headline: config.headline, source: config.source, needsHeadline: outputNeedsHeadline(output) });
  for (const slide of slides) {
    const content = record(slide.content);
    for (const issue of readinessIssues({ headline: content.title ?? content.heading, source: content.source })) {
      if (!issues.some((known) => known.field === issue.field)) issues.push({ ...issue, message: `${issue.message.replace(/\.$/, "")} di salah satu halaman.` });
    }
  }
  return issues;
}

/** Before posting: the render's checks plus a caption that was written (not empty, not the template caption). */
export function publishReadiness(output: OutputLike | null | undefined, slides: SlideLike[], caption: string | null | undefined): ReadinessIssue[] {
  return [...renderReadiness(output, slides), ...readinessIssues({ caption: { text: caption ?? "" }, checkCaption: true })];
}
