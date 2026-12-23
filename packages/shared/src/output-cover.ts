/**
 * Cover image for a video output, stored as `output.config.cover`.
 * - auto: first frame of the rendered video
 * - frame: frame of the reel at `timeSeconds`, counted in the source video (as every time in the editor)
 * - upload: an image asset of the same content, fitted to 9:16
 * - design: a cover template (isReelsCoverTemplate) with its texts; the photo is an image of the
 *   content (`assetId`) or a frame of its source video (`assetId` + `timeSeconds`)
 */
export type OutputCoverMode = "auto" | "frame" | "upload" | "design";
export interface OutputCoverConfig {
  mode: OutputCoverMode;
  timeSeconds?: number;
  assetId?: string;
  /** design: the cover template and its texts (title with **word**, label, second line). */
  templateId?: string;
  title?: string;
  badge?: string;
  subtitle?: string;
  /** design, Stiker kit cover: its rubrik tag (berita, kyc, ulasan, hottake, mokuzine, kolab). */
  rubrik?: string;
  /** design, a cover drawn dark or light: which one (missing = dark). */
  theme?: "gelap" | "terang";
  /** design: the logo's size (1 = the design's own; missing = 1), the workspace's when the design was chosen. */
  logoScale?: number;
}

export const OUTPUT_COVER_MODES: readonly OutputCoverMode[] = ["auto", "frame", "upload", "design"];
const COVER_TEXT_MAX = 300;
const COVER_RUBRIKS = ["berita", "kyc", "ulasan", "hottake", "mokuzine", "kolab"];
/** Renders are capped at 180 seconds of media. */
export const MAX_COVER_SECONDS = 180;
/** The latest second a cover frame may have: a reel can be cut from late in a long source video. */
const MAX_COVER_SOURCE_SECONDS = 4 * 3600;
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
    if (typeof time !== "number" || !Number.isFinite(time) || time < 0 || time > MAX_COVER_SOURCE_SECONDS) return "Waktu cover harus 0 detik sampai akhir video sumber.";
  }
  if (cover.mode === "upload") {
    if (typeof cover.assetId !== "string" || !/^[\w-]{1,128}$/.test(cover.assetId)) return "Pilih gambar cover terlebih dahulu.";
  }
  if (cover.mode === "design") {
    if (typeof cover.templateId !== "string" || !/^tmpl_[a-z0-9_]{1,60}$/.test(cover.templateId)) return "Pilih desain cover terlebih dahulu.";
    if (cover.assetId !== undefined && (typeof cover.assetId !== "string" || !/^[\w-]{1,128}$/.test(cover.assetId))) return "Foto cover tidak valid.";
    const time = cover.timeSeconds;
    if (time !== undefined && (typeof time !== "number" || !Number.isFinite(time) || time < 0 || time > MAX_COVER_SOURCE_SECONDS)) return "Waktu foto cover harus 0 detik sampai akhir video sumber.";
    if (cover.rubrik !== undefined && (typeof cover.rubrik !== "string" || !COVER_RUBRIKS.includes(cover.rubrik))) return "Rubrik cover tidak dikenal.";
    if (cover.theme !== undefined && cover.theme !== "gelap" && cover.theme !== "terang") return "Tema cover tidak dikenal.";
    if (cover.logoScale !== undefined && (typeof cover.logoScale !== "number" || !(cover.logoScale >= 0.4 && cover.logoScale <= 1.8))) return "Ukuran logo cover tidak valid.";
    for (const key of ["title", "badge", "subtitle"]) {
      const text = cover[key];
      if (text !== undefined && (typeof text !== "string" || text.length > COVER_TEXT_MAX)) return `Teks cover maksimal ${COVER_TEXT_MAX} karakter.`;
    }
  }
  return null;
}

/** Normalised cover config; anything invalid falls back to automatic. */
export function resolveCoverConfig(input: unknown): OutputCoverConfig {
  if (!input || validateCoverConfig(input)) return { mode: "auto" };
  const cover = input as OutputCoverConfig;
  if (cover.mode === "frame") return { mode: "frame", timeSeconds: cover.timeSeconds };
  if (cover.mode === "upload") return { mode: "upload", assetId: cover.assetId };
  if (cover.mode === "design") {
    return {
      mode: "design", templateId: cover.templateId, title: cover.title || "", badge: cover.badge || "", subtitle: cover.subtitle || "",
      ...(cover.rubrik ? { rubrik: cover.rubrik } : {}), ...(cover.theme ? { theme: cover.theme } : {}), ...(cover.logoScale !== undefined ? { logoScale: cover.logoScale } : {}),
      ...(cover.assetId ? { assetId: cover.assetId } : {}), ...(cover.timeSeconds !== undefined ? { timeSeconds: cover.timeSeconds } : {}),
    };
  }
  return { mode: "auto" };
}

/**
 * Frame time inside a rendered video of `durationSeconds`; auto is the first frame. A cut video
 * (Potong video, Belah klip) says with `inReel` where the source second it was picked at plays.
 */
export function coverFrameSeconds(cover: OutputCoverConfig, durationSeconds?: number | null, inReel: (seconds: number) => number = (seconds) => seconds): number {
  if (cover.mode !== "frame") return 0;
  const time = Math.max(0, inReel(cover.timeSeconds || 0));
  // Seeking to the very end yields no frame; stay one frame (at 30 fps) before it.
  if (durationSeconds && Number.isFinite(durationSeconds) && durationSeconds > 0) return Math.min(time, Math.max(0, durationSeconds - 1 / 30));
  return time;
}
