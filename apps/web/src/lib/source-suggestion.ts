import { writable } from "svelte/store";

/**
 * The content page asks the open editor to put a source line in the design (a copyright
 * suggestion picked in the caption panel). The editor applies it, says so in a toast with
 * Urungkan, and clears the request so a later editor does not apply it again.
 */
export const sourceRequest = writable<{ text: string } | null>(null);

export const requestSource = (text: string) => sourceRequest.set({ text: text.trim() });
