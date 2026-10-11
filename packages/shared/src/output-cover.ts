/**
 * Cover image for a video output, stored as `output.config.cover`.
 * - auto: first frame of the rendered video
 * - frame: frame of the rendered video at `timeSeconds`
 * - upload: an image asset of the same content, fitted to 9:16
 */
export type OutputCoverMode = "auto" | "frame" | "upload";
export interface OutputCoverConfig {
  mode: OutputCoverMode;
  timeSeconds?: number;
  assetId?: string;
}

export const OUTPUT_COVER_MODES: readonly OutputCoverMode[] = ["auto", "frame", "upload"];
/** Renders are capped at 180 seconds of media. */
export const MAX_COVER_SECONDS = 180;
export const COVER_WIDTH = 1080;
export const COVER_HEIGHT = 1920;

/** Returns an Indonesian error message, or null when the cover config is valid (or absent). */
export function validateCoverConfig(input: unknown): string | null {
  if (input === undefined || input === null) return null;
  if (typeof input !== "object" || Array.isArray(input)) return "Pengaturan cover tidak valid.";
  const cover = input as Record<string, unknown>;
  if (!OUTPUT_COVER_MODES.includes(cover.mode as OutputCoverMode)) return "Mode cover tidak dikenal.";
  if (cover.mode === "frame") {
    const time = cover.timeSeconds;
    if (typeof time !== "number" || !Number.isFinite(time) || time < 0 || time > MAX_COVER_SECONDS) return `Waktu cover harus 0–${MAX_COVER_SECONDS} detik.`;
  }
  if (cover.mode === "upload") {
    if (typeof cover.assetId !== "string" || !/^[\w-]{1,128}$/.test(cover.assetId)) return "Pilih gambar cover terlebih dahulu.";
  }
  return null;
}

/** Normalised cover config; anything invalid falls back to automatic. */
export function resolveCoverConfig(input: unknown): OutputCoverConfig {
  if (!input || validateCoverConfig(input)) return { mode: "auto" };
  const cover = input as OutputCoverConfig;
  if (cover.mode === "frame") return { mode: "frame", timeSeconds: cover.timeSeconds };
  if (cover.mode === "upload") return { mode: "upload", assetId: cover.assetId };
  return { mode: "auto" };
}

/** Frame time inside a rendered video of `durationSeconds`; auto is the first frame. */
export function coverFrameSeconds(cover: OutputCoverConfig, durationSeconds?: number | null): number {
  if (cover.mode !== "frame") return 0;
  const time = Math.max(0, cover.timeSeconds || 0);
  // Seeking to the very end yields no frame; stay one frame (at 30 fps) before it.
  if (durationSeconds && Number.isFinite(durationSeconds) && durationSeconds > 0) return Math.min(time, Math.max(0, durationSeconds - 1 / 30));
  return time;
}
