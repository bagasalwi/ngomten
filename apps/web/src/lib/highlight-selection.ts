import { createSelection } from "$lib/element-edit";

/**
 * The Mokultur Highlight element selected for resizing. Shared between the preview (click an
 * element) and the inspector (focus a related input), so both point at the same thing.
 */
export type HighlightPart = "logo" | "headline" | "label" | "media";

export const highlightSelection = createSelection<HighlightPart>();

/** Which element an inspector field group belongs to. */
export function partForGroup(group: string): HighlightPart | null {
  return ({ Logo: "logo", Judul: "headline", Label: "label", Video: "media" } as Record<string, HighlightPart>)[group] ?? null;
}
