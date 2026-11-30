/**
 * Caption pertama = "Tampilkan 3 pilihan" (workspace setting firstCaption): a new content's three
 * caption options stay open in the Caption panel until the person picks one or keeps the AI's
 * suggestion. Which runs were settled by "Tetap pakai ini" is remembered on this device; picking
 * another option needs no memory (the caption is then no longer the automatic pick).
 */
const KEY = "mokusocial:first-caption-reviewed";
const KEEP = 200;

let reviewed = $state<string[]>([]);

/** Called once the page is in the browser (not at import: the server render has no storage). */
export function loadFirstCaptionReviewed() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (Array.isArray(saved)) reviewed = saved.filter((id) => typeof id === "string").slice(-KEEP);
  } catch { /* storage blocked or a broken value: nothing is settled yet */ }
}

export const firstCaptionReviewed = (generationId: string | null | undefined) => !!generationId && reviewed.includes(generationId);

export function markFirstCaptionReviewed(generationId: string) {
  if (reviewed.includes(generationId)) return;
  reviewed = [...reviewed, generationId].slice(-KEEP);
  try { localStorage.setItem(KEY, JSON.stringify(reviewed)); } catch { /* kept for this visit only */ }
}

/** The run a caption was picked from automatically, when its options can still be chosen between. */
export function autoPickedGeneration(caption: { generationMetadata?: unknown } | null | undefined): string | null {
  const meta = (caption?.generationMetadata || null) as { autoPick?: unknown; generationId?: unknown; variant?: { of?: unknown } } | null;
  if (!meta?.autoPick || typeof meta.generationId !== "string") return null;
  return Number(meta.variant?.of) > 1 ? meta.generationId : null;
}
