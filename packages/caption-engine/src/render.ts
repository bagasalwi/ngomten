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

/**
 * Renders a structured caption into its copy-paste text: one blank line between sections.
 */
export function renderStructuredCaption(value: StructuredCaption): string {
  const metadataBlock = [
    `Anime/Film: ${value.metadata.title || "TBA"}`,
    `Studio: ${value.metadata.studio || "TBA"}`,
    `Genre/Status: ${value.metadata.genreStatus || "TBA"}`,
    `Release: ${value.metadata.release || "TBA"}`,
  ].join("\n");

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
