export * from "./ai";
export * from "./align";
export * from "./identify";
export * from "./lrclib";
export * from "./resolve";
export * from "./text";
export * from "./translate";
export * from "./transcript-timing";
import type { LyricsResolvePayload } from "@mokusocial/shared";

/**
 * `lyrics.resolve` job payload. Extends the shared contract with optional fields the
 * editor and the follow-up (wait-for-transcript) runs use.
 */
export interface LyricsJobPayload extends LyricsResolvePayload {
  /** Manual song time at clip start; skips automatic alignment. */
  clipOffsetSeconds?: number;
  /** Matches `config.lyrics.requestId`; stale runs are ignored. */
  requestId?: string;
  /** Follow-up run waiting for the speech transcript (count of waits so far). */
  waitForTranscript?: number;
}
export * from "./romaji";
