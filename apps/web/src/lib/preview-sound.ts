import { writable } from "svelte/store";
import type { ReelAudio } from "@ngomten/template-engine/src/reel-audio";
import type { VideoPeaks } from "$lib/video-peaks";

/**
 * Preview audio on this device only. Volume follows the device; this only
 * mutes or unmutes. It never changes the rendered video.
 */
const KEY = "ngomten:preview-muted";

function read(): boolean {
  try { return typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "1"; }
  catch { return false; }
}

export const previewMuted = writable<boolean>(read());

previewMuted.subscribe((muted) => {
  try { if (typeof localStorage !== "undefined") localStorage.setItem(KEY, muted ? "1" : "0"); }
  catch { /* storage unavailable: keep the in-memory value */ }
});

/**
 * The open reel's sound (Audio task, config.audio): what the playback bar plays beside the video.
 * Null outside the Reels editor. `peaks` is the video's own loudness, for music that steps back
 * while somebody speaks.
 */
export interface PreviewSound { audio: ReelAudio; music: { src: string; name: string; seconds: number } | null; peaks: VideoPeaks | null }
export const previewSound = writable<PreviewSound | null>(null);
/** The video's volume now (0–1), written by the playback bar from the reel's volume, mute and fades. */
export const previewGain = writable(1);
/** Keeps a preview's video on this device's mute and the reel's own volume. */
export function setPreviewSound(video: HTMLMediaElement | null | undefined, muted: boolean, gain: number) {
  if (!video) return;
  // iPhones and iPads ignore `volume`, but silence they understand.
  video.muted = muted || gain <= 0;
  // Above 100% plays at full here: an element cannot be louder than its file (the render can).
  video.volume = Math.max(0, Math.min(1, gain));
}
/** iPhones and iPads play every element at the device's volume: levels and fades are heard only in the render. */
export function volumeIsFixed(): boolean {
  if (typeof Audio === "undefined") return false;
  const probe = new Audio();
  probe.volume = 0.5;
  return probe.volume !== 0.5;
}
