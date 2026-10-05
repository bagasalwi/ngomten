# Another studio + deterministic caption tags

Date: 2026-10-04

## Problem
1. "Another" (2012 TV anime) shows `Studio: Tidak terverifikasi`. The title is a common English
   word, so it is unsafe for fuzzy matching:
   - KB aliases are tested against free-form context (`detectKnownTitle`), so a loose
     `/\banother\b/` alias would hijack any text containing "another".
   - Jikan `q=Another` returns several entries; a substring hit like "Another Day" scores 0.9.
   - Google research `resultMatchesTitle` accepts any result title containing the word.
2. The template category tag ("Know Your Culture, Anime") is derived in the worker from the
   AI-written `genreStatus` (`genreStatus.split("/")[0]`), so the model decides the main tag.

## Changes
### caption-engine (`packages/caption-engine/src`)
- KB entries get an optional `exactTitles` list. Entries with `exactTitles` are matched only when
  the normalized query equals one of them (never from free text). Add Another:
  title Another, studio P.A. Works, genre Horror / Mystery / Completed, release 2012-01-10,
  entityType anime, sourceUrl MyAnimeList 11111. No copyright (not verified; editorial fallback
  still applies).
- KB facts carry `sourceUrl` where known, so provenance shows source + URL + confidence.
- Jikan (`pickJikanCandidate`): reject ambiguous results, i.e. 2+ exact title matches that
  disagree on studio. Single-word queries require an exact title match (score 1).
- Research (`resultMatchesTitle`): for single-word titles the result title must start with the
  title followed by a separator/end (`Another (TV) - MyAnimeList` OK, `Another Eden` rejected).
- Legacy `resolve()` returns `source`/`sourceUrl`; worker METADATA_RESOLVE stores them as
  `sourceName`/`sourceUrl` on content_metadata rows.
- New `buildCaptionTags(entityType)` / `formatCaptionCategory(entityType)`:
  `["Know Your Culture"]` + `"Anime"` iff entityType anime, `"Film"` iff entityType film.
  `generateDetailed` returns `tags` and `category`; AI output is never consulted.

### worker / web API
- Worker auto-caption: category = `formatCaptionCategory(entityType)` from the report (or the
  stored caption's `factsUsed.entityType`), stored with `tags` in generationMetadata.
- Caption API route stores `tags`/`category` in generationMetadata.

### Not changed
- Rendered caption format (headline/hook/body/metadata/engagement/copyright/disclaimer/hashtags).
- Unrelated local edits (web UI files, editorial fallback edits in facts.ts).

## Tests (DB-free, `tests/caption_another_tags.test.ts`)
- Another resolves via KB with P.A. Works, source knowledge_base, sourceUrl, confidence >= 0.9.
- Free text containing "another" does not trigger the Another KB entry.
- Jikan: exact Another accepted, "Another Day" / ambiguous exact matches rejected.
- Research: single-word title rejects "Another Eden" results.
- generateDetailed for Another: Studio P.A. Works, provenance verified, format unchanged.
- Tag rules for each entityType, plus AI output that tries to set a different genre.

## Verification
- `bun test` on caption test files only (never `tests/worker.test.ts`).
- `cd apps/web && bun run build`.
