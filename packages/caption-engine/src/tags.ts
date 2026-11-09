/**
 * Deterministic caption tags (template category, e.g. "Know Your Culture, Anime").
 *
 * The main tags are decided by policy from the resolved entityType only. AI output (genreStatus,
 * hashtags, headline) is never consulted, so a model writing "Genre/Status: Film / ..." for an
 * anime cannot change the tag. The first tag is the workspace brand's category (its "always"
 * tag, e.g. Mokultur's "Know Your Culture"); then the kind's badge (work-kinds.ts: Anime, Film,
 * Series, Music, Game; a person, an event and a general topic add none).
 */
import type { CaptionEntityType, VerifiedFacts } from "@mokusocial/shared";
import { DEFAULT_WORK_KINDS } from "./work-kinds";

export type CaptionTag = string;

export function buildCaptionTags(entityType?: CaptionEntityType | null, facts?: Pick<VerifiedFacts, "format">, alwaysTag?: string | null): CaptionTag[] {
  const tags: CaptionTag[] = alwaysTag?.trim() ? [alwaysTag.trim()] : [];
  if (facts?.format?.value.toLowerCase() === "short anime" || facts?.format?.value.toLowerCase() === "short_anime") {
    tags.push("Short Anime");
    return tags;
  }
  const badge = entityType ? DEFAULT_WORK_KINDS[entityType]?.badge : null;
  if (badge) tags.push(badge);
  return tags;
}

/** Category string in the existing template format ("Know Your Culture, Anime"). */
export function formatCaptionCategory(entityType?: CaptionEntityType | null, facts?: Pick<VerifiedFacts, "format">, alwaysTag?: string | null): string {
  return buildCaptionTags(entityType, facts, alwaysTag).join(", ");
}
