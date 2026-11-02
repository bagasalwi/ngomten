/**
 * A new caption fills an output's headline and source credit when the output still shows a
 * placeholder there. `config.headline` is text; a non-string value (an old brand-kit style object
 * written to the wrong place, see withDefaultBrandKit) counts as no headline, never as text.
 */

import { isPlaceholderHeadline } from "@mokusocial/shared";

const RAW_TWEET_MARKERS = ["🗣", "he said the word"];

/** True when an AI headline may replace this one: none yet, a raw tweet, the sample or the content's title. */
export function isReplaceableHeadline(headline: unknown, contentTitle?: string | null): boolean {
  if (typeof headline !== "string" || !headline.trim()) return true;
  // The samples and the old template caption's headline ("karya ini: …"), see shared/placeholders.ts.
  if (isPlaceholderHeadline(headline)) return true;
  if (RAW_TWEET_MARKERS.some((marker) => headline.includes(marker))) return true;
  return Boolean(contentTitle) && headline === contentTitle;
}

/** The output config after a caption: the AI headline where the old one was a placeholder, the first copyright line as source. */
export function captionSyncedConfig(
  config: Record<string, any> | null | undefined,
  caption: { headline?: string | null; copyright?: string | null },
  contentTitle?: string | null,
): Record<string, any> {
  const cfg = config && typeof config === "object" ? config : {};
  const next: Record<string, any> = { ...cfg };
  if (caption.headline && isReplaceableHeadline(cfg.headline, contentTitle)) next.headline = caption.headline;
  if (caption.copyright) next.source = caption.copyright;
  return next;
}
