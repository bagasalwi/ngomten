import type { StructuredCaption } from "@mokusocial/shared";

/**
 * Rendering a structured caption into its copy-paste text. No network and no Node APIs, so the
 * editor imports it too (`@mokusocial/caption-engine/src/render`) to show an edit live.
 */

/**
 * Normalizes caption text, stripping prohibited characters like em dashes (Section 33.11)
 */
export function normalizeCaptionText(text: string): string {
  return text
    .replaceAll("—", ",")
    .replaceAll("–", "-")
    .replaceAll("*", "")
    .trim();
}

/** A data line's value only when it says something: empty and "TBA" are left out. */
const known = (value: string | undefined) => {
  const text = String(value ?? "").trim();
  return text && text.toUpperCase() !== "TBA" ? text : "";
};

/**
 * Renders a structured caption into its copy-paste text: one blank line between sections. Data
 * lines (Anime/Film, Studio, Genre/Status, Release) are written only for known values; with none
 * known the data block is left out.
 */
export function renderStructuredCaption(value: StructuredCaption): string {
  const metadata = value.metadata ?? {};
  const metadataBlock = ([
    ["Anime/Film", metadata.title],
    ["Studio", metadata.studio],
    ["Genre/Status", metadata.genreStatus],
    ["Release", metadata.release],
  ] as const).filter(([, field]) => known(field)).map(([label, field]) => `${label}: ${known(field)}`).join("\n");

  const copyrightBlock =
    value.copyright && value.copyright.length > 0
      ? value.copyright.join("\n")
      : "";

  // The headline becomes the content/design title; the copy-paste caption starts at the hook.
  const sections = [
    value.hook,
    value.body,
    metadataBlock,
    value.engagement,
    ...(copyrightBlock ? [copyrightBlock] : []),
    value.disclaimer,
    value.hashtags.join(" "),
  ];

  return normalizeCaptionText(sections.filter(Boolean).join("\n\n"));
}
