/**
 * "Saran AI" for the Mokultur Highlight label: line 1 = artist, line 2 = song.
 * Order: a song an editor already confirmed on this content (Mokultur Music output, then the
 * stored lyrics identification), then `identifySong` (same AI settings and web search as the
 * lyrics job) within a time limit, then the title/filename heuristic. Never writes anything.
 */
import { guessSongFromTitle, type SongContext, type SongIdentification } from "@mokusocial/lyrics";

export type LabelSuggestionSource = "music" | "lyrics" | "ai" | "heuristic";
export interface LabelSuggestion { line1: string; line2: string; source: LabelSuggestionSource; confidence?: number }
export interface KnownSong { title?: string | null; artist?: string | null; source: "music" | "lyrics" }

export interface LabelSuggestDeps {
  /** Songs already identified for this content, best first. */
  knownSongs(): Promise<KnownSong[]>;
  context(): Promise<SongContext>;
  identify(context: SongContext): Promise<SongIdentification | null>;
  timeoutMs?: number;
}

export const LABEL_SUGGEST_TIMEOUT_MS = 20_000;
const LINE_MAX = 80;
const clean = (value: unknown) => typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, LINE_MAX) : "";

export async function suggestHighlightLabel(deps: LabelSuggestDeps): Promise<LabelSuggestion | null> {
  for (const song of await deps.knownSongs().catch(() => [] as KnownSong[])) {
    const artist = clean(song.artist), title = clean(song.title);
    if (artist && title) return { line1: artist, line2: title, source: song.source };
  }
  const context = await deps.context();
  const fallback = guessSongFromTitle(context.title) ?? guessSongFromTitle(context.filename);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), deps.timeoutMs ?? LABEL_SUGGEST_TIMEOUT_MS); });
  let found: SongIdentification | null;
  try {
    found = await Promise.race([deps.identify(context).catch(() => null), timeout]) ?? fallback;
  } finally {
    clearTimeout(timer);
  }
  const artist = clean(found?.artist), title = clean(found?.title);
  if (!found || !artist || !title) return null;
  return { line1: artist, line2: title, source: found.method === "heuristic" ? "heuristic" : "ai", confidence: found.confidence };
}
