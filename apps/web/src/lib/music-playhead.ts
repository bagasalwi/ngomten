import { writable } from "svelte/store";

/** Playback position of the Mokultur Music preview (seconds), shared with the lyrics panel. */
export const musicPlayhead = writable(0);

/** Seek requests from the lyrics panel to the preview; the preview resets it to null. */
export const musicSeek = writable<number | null>(null);
