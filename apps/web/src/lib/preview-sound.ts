import { writable } from "svelte/store";

/**
 * Preview audio on this device only. Volume follows the device; this only
 * mutes or unmutes. It never changes the rendered video.
 */
const KEY = "mokusocial:preview-muted";

function read(): boolean {
  try { return typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "1"; }
  catch { return false; }
}

export const previewMuted = writable<boolean>(read());

previewMuted.subscribe((muted) => {
  try { if (typeof localStorage !== "undefined") localStorage.setItem(KEY, muted ? "1" : "0"); }
  catch { /* storage unavailable: keep the in-memory value */ }
});
