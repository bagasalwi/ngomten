/**
 * Deterministic caption tags (template category, e.g. "Know Your Culture, Anime").
 *
 * The main tags are decided by policy from the resolved entityType only. AI output (genreStatus,
 * hashtags, headline) is never consulted, so a model writing "Genre/Status: Film / ..." for an
 * anime cannot change the tag.
 */
import type { CaptionEntityType, VerifiedFacts } from "@mokusocial/shared";

export const CAPTION_TAG_ALWAYS = "Know Your Culture" as const;
export type CaptionTag = typeof CAPTION_TAG_ALWAYS | "Anime" | "Film" | "Short Anime";

export function buildCaptionTags(entityType?: CaptionEntityType | null, facts?: Pick<VerifiedFacts, "format">): CaptionTag[] {
  const tags: CaptionTag[] = [CAPTION_TAG_ALWAYS];
  if (facts?.format?.value.toLowerCase() === "short anime" || facts?.format?.value.toLowerCase() === "short_anime") {
    tags.push("Short Anime");
    return tags;
  }
  if (entityType === "anime") tags.push("Anime");
  if (entityType === "film") tags.push("Film");
  return tags;
}

/** Category string in the existing template format ("Know Your Culture, Anime"). */
export function formatCaptionCategory(entityType?: CaptionEntityType | null, facts?: Pick<VerifiedFacts, "format">): string {
  return buildCaptionTags(entityType, facts).join(", ");
}
