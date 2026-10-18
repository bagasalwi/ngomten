/**
 * Fill empty image slots of carousel/single-image slides with frames taken from the source
 * video. Slots the user already filled are never touched; frames are used in order (cover
 * first) and only repeat when there are more empty slots than frames.
 */
export const IMAGE_SLOT_KEYS = ["image", "secondaryImage", "tertiaryImage", "quaternaryImage"] as const;

export interface SlideLike {
  id: string;
  position: number;
  content: Record<string, unknown>;
}

export function fillEmptyImageSlots<T extends SlideLike>(slides: T[], frameIds: string[]): { slide: T; content: Record<string, unknown> }[] {
  if (!frameIds.length) return [];
  const changed: { slide: T; content: Record<string, unknown> }[] = [];
  let next = 0;
  for (const slide of [...slides].sort((a, b) => a.position - b.position)) {
    let content: Record<string, unknown> | null = null;
    for (const key of IMAGE_SLOT_KEYS) {
      // Only slots the template defines (present as a key) and that are still empty.
      if (!(key in slide.content) || slide.content[key]) continue;
      content ??= { ...slide.content };
      content[key] = frameIds[next % frameIds.length];
      next++;
    }
    // Ranking List: each row's still (rows[].image) is a slot too.
    if (Array.isArray(slide.content.rows) && slide.content.rows.some((row: any) => row && typeof row === "object" && !row.image)) {
      content ??= { ...slide.content };
      content.rows = (slide.content.rows as any[]).map((row) => row && typeof row === "object" && !row.image ? { ...row, image: frameIds[next++ % frameIds.length] } : row);
    }
    if (content) changed.push({ slide, content });
  }
  return changed;
}
