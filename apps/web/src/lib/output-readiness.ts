/**
 * Whether an output may be rendered or posted (spec 2 Nov 2026, P0-3): no sample text as if final
 * (the old template caption's "karya ini: …", "© SOURCE / OFFICIAL PRODUCTION COMMITTEE"), a
 * headline where the design shows one, and a written caption to post. Pure: the editor lists the
 * issues and the post API refuses with the same words. Render is never refused for them (Bagas,
 * 2 Nov 2026: "Tetap bisa dirender"); renderReadiness is the part of the list about the design.
 */
import { readinessIssues, type ReadinessIssue } from "@ngomten/shared/src/placeholders";
import { mentionsOrigin, type ContentOrigin } from "@ngomten/shared/src/source-post";
import { isCleanReel, isLayersReel, isMusicLayout, isMusicLyrics, isPhotoReel, isReelsDesign } from "@ngomten/template-engine";

export type { ReadinessIssue };
export { blockingIssues } from "@ngomten/shared/src/placeholders";

/** The content's origin as the checks need it: the value, whether a person confirmed it, whether it came from a post. */
export interface OriginInfo { origin?: ContentOrigin | null; confirmed?: boolean; fromPost?: boolean }

const ORIGIN_WORDS: Record<string, string> = { ai_generated: "video AI", fan_made: "buatan fan" };

type OutputLike = { type?: string | null; templateId?: string | null; config?: unknown };
type SlideLike = { content?: unknown };

const record = (value: unknown): Record<string, any> => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, any> : {});

/** The editorial reels show the headline; music, quote/compare/facts, Kutipan, builder and photo designs have their own text. */
export function outputNeedsHeadline(output: OutputLike): boolean {
  if (output.type !== "video") return false;
  const style = record(output.config).layoutStyle ?? output.templateId;
  return ![isMusicLyrics, isMusicLayout, isReelsDesign, isLayersReel, isCleanReel, isPhotoReel].some((is) => is(style) || is(output.templateId));
}

/**
 * Before a render: sample text in the design (and its slides), no headline where it shows one, and
 * for AI or fan content a headline that says so ("Seorang fan membuat video AI …").
 */
export function renderReadiness(output: OutputLike | null | undefined, slides: SlideLike[] = [], origin: OriginInfo = {}): ReadinessIssue[] {
  if (!output) return [];
  const config = record(output.config);
  const issues = readinessIssues({ headline: config.headline, source: config.source, needsHeadline: outputNeedsHeadline(output) });
  const headline = typeof config.headline === "string" ? config.headline.replace(/\*\*/g, "") : "";
  if (origin.origin && ORIGIN_WORDS[origin.origin] && headline.trim() && !mentionsOrigin(headline, origin.origin)) {
    issues.push({ field: "headline", task: "judul", message: `Judul belum menyebut bahwa ini ${ORIGIN_WORDS[origin.origin]} (Asal konten: ${origin.origin === "ai_generated" ? "AI-generated" : "Fan made"}).` });
  }
  for (const slide of slides) {
    const content = record(slide.content);
    for (const issue of readinessIssues({ headline: content.title ?? content.heading, source: content.source })) {
      if (!issues.some((known) => known.field === issue.field)) issues.push({ ...issue, message: `${issue.message.replace(/\.$/, "")} di salah satu halaman.` });
    }
  }
  return issues;
}

/**
 * Before posting: the render's checks, a caption that was written (not empty, not the template
 * caption) and names AI or fan content as such; a warning while the origin of an imported post is
 * not settled ("Tidak jelas" or not chosen).
 */
export function publishReadiness(output: OutputLike | null | undefined, slides: SlideLike[], caption: string | null | undefined, origin: OriginInfo = {}): ReadinessIssue[] {
  const issues = [...renderReadiness(output, slides, origin), ...readinessIssues({ caption: { text: caption ?? "" }, checkCaption: true })];
  const text = caption ?? "";
  if (origin.origin && ORIGIN_WORDS[origin.origin] && text.trim() && !issues.some((issue) => issue.field === "caption") && !mentionsOrigin(text, origin.origin)) {
    issues.push({ field: "caption", task: "caption", message: `Caption belum menyebut bahwa ini ${ORIGIN_WORDS[origin.origin]}.` });
  }
  if (origin.origin === "tidak_jelas" || (origin.fromPost && !origin.confirmed)) {
    issues.push({ field: "origin", task: "caption", blocking: false, message: "Asal konten belum dipastikan (resmi, fan made, atau AI). Pastikan di Caption → Opsi lain sebelum dipublikasikan." });
  }
  return issues;
}
