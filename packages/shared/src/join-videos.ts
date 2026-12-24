/**
 * "Gabung video & foto": the limits the editor, the route and the worker share. Videos and photos
 * of one content, in play order, become one new source video; a photo is held for `photoSeconds`
 * with a slow zoom (docs/foto-jadi-video.md, tahap 1).
 */
export const JOIN_VIDEOS_MIN = 2;
export const JOIN_VIDEOS_MAX = 8;
/** Videos and photos together. */
export const JOIN_ITEMS_MAX = 20;
export const JOIN_VIDEOS_MAX_SECONDS = 15 * 60;
export const JOIN_PHOTO_SECONDS = { min: 1, max: 10, default: 3 } as const;

export type JoinKind = "video" | "image";

/** An Indonesian message when this list cannot be joined, or null. One photo alone may become a video. */
export function joinListProblem(kinds: readonly JoinKind[]): string | null {
  const videos = kinds.filter((kind) => kind === "video").length;
  if (kinds.length === 0) return "Pilih video atau foto.";
  if (kinds.length > JOIN_ITEMS_MAX) return `Maksimal ${JOIN_ITEMS_MAX} video dan foto.`;
  if (videos > JOIN_VIDEOS_MAX) return `Maksimal ${JOIN_VIDEOS_MAX} video.`;
  if (videos === kinds.length && videos < JOIN_VIDEOS_MIN) return `Pilih minimal ${JOIN_VIDEOS_MIN} video, atau tambahkan foto.`;
  return null;
}

/** How long each photo is shown: a whole number of seconds in range, the default when absent, null when invalid. */
export function joinPhotoSeconds(value: unknown): number | null {
  if (value === undefined || value === null) return JOIN_PHOTO_SECONDS.default;
  return typeof value === "number" && Number.isInteger(value) && value >= JOIN_PHOTO_SECONDS.min && value <= JOIN_PHOTO_SECONDS.max ? value : null;
}

/** The joined file's name: "Gabungan 3 video.mp4", "Video dari 4 foto.mp4", "Gabungan 2 video + 3 foto.mp4". */
export function joinedFileName(kinds: readonly JoinKind[]): string {
  const videos = kinds.filter((kind) => kind === "video").length, photos = kinds.length - videos;
  if (!photos) return `Gabungan ${videos} video.mp4`;
  if (!videos) return `Video dari ${photos} foto.mp4`;
  return `Gabungan ${videos} video + ${photos} foto.mp4`;
}

// Tahap 3: each photo's own length, motion, fit and focus, and how one part gives way to the next.

/** How a photo moves: "auto" zooms in and out by turns, as before tahap 3. */
export type PhotoMotion = "auto" | "in" | "out" | "pan" | "still";
/** "fit": whole, over its own blur (Utuh); "fill": cropped to fill the frame at its focus (Isi penuh). */
export type PhotoFit = "fit" | "fill";
export type JoinTransition = "cut" | "fade";
/** A photo's settings as sent; what is left out follows the defaults. Focus is in percent of the photo. */
export interface PhotoPart { seconds?: number; motion?: PhotoMotion; fit?: PhotoFit; focusX?: number; focusY?: number }
export type ResolvedPhotoPart = Required<PhotoPart>;

export const PHOTO_MOTIONS: ReadonlyArray<{ value: PhotoMotion; label: string }> = [
  { value: "auto", label: "Otomatis" }, { value: "in", label: "Mendekat" }, { value: "out", label: "Menjauh" }, { value: "pan", label: "Geser" }, { value: "still", label: "Diam" },
];
export const PHOTO_FITS: ReadonlyArray<{ value: PhotoFit; label: string }> = [{ value: "fit", label: "Utuh" }, { value: "fill", label: "Isi penuh" }];
export const JOIN_TRANSITIONS: ReadonlyArray<{ value: JoinTransition; label: string }> = [{ value: "cut", label: "Potong" }, { value: "fade", label: "Pudar" }];
/** The longest crossfade; shorter when a part is short, so every part still shows on its own. */
export const JOIN_FADE_SECONDS = 0.5;

const MOTIONS = new Set(PHOTO_MOTIONS.map((item) => item.value));
const FITS = new Set(PHOTO_FITS.map((item) => item.value));
const percent = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;

/** An Indonesian message when a photo's settings are not valid, or null (null and {} are valid). */
export function photoPartProblem(part: unknown): string | null {
  if (part === null || part === undefined) return null;
  if (typeof part !== "object" || Array.isArray(part)) return "Pengaturan foto tidak valid.";
  const value = part as Record<string, unknown>;
  if (value.seconds !== undefined && joinPhotoSeconds(value.seconds) === null) return "Lama foto tidak valid.";
  if (value.motion !== undefined && !MOTIONS.has(value.motion as PhotoMotion)) return "Gerak foto tidak valid.";
  if (value.fit !== undefined && !FITS.has(value.fit as PhotoFit)) return "Tampilan foto tidak valid.";
  if ((value.focusX !== undefined && !percent(value.focusX)) || (value.focusY !== undefined && !percent(value.focusY))) return "Titik fokus foto tidak valid.";
  return null;
}

/** A photo's settings with the defaults filled in (the length from "Lama tiap foto"). */
export function resolvePhotoPart(part: PhotoPart | null | undefined, defaultSeconds: number = JOIN_PHOTO_SECONDS.default): ResolvedPhotoPart {
  return {
    seconds: part?.seconds ?? defaultSeconds,
    motion: part?.motion ?? "auto",
    fit: part?.fit ?? "fit",
    focusX: part?.focusX ?? 50,
    focusY: part?.focusY ?? 50,
  };
}

/** The crossfade for parts of these lengths: at most JOIN_FADE_SECONDS and half the shortest part; 0 for one part. */
export function joinFadeSeconds(lengths: readonly number[]): number {
  if (lengths.length < 2) return 0;
  return Math.round(Math.min(JOIN_FADE_SECONDS, Math.min(...lengths) / 2) * 1000) / 1000;
}

/** The joined video's length: the parts' lengths, less the overlaps of a fade. */
export function joinedLength(lengths: readonly number[], transition: JoinTransition = "cut"): number {
  const sum = lengths.reduce((total, length) => total + length, 0);
  return transition === "fade" ? sum - joinFadeSeconds(lengths) * (lengths.length - 1) : sum;
}

/** Where each part starts in the joined video. */
export function joinedStarts(lengths: readonly number[], transition: JoinTransition = "cut"): number[] {
  const fade = transition === "fade" ? joinFadeSeconds(lengths) : 0;
  let at = 0;
  return lengths.map((length) => { const start = Math.round(at * 1000) / 1000; at += length - fade; return start; });
}

/** Whether a photo's focus point changes what is seen: a zoom goes toward it, a crop keeps it. */
export function photoFocusMatters(part: Pick<ResolvedPhotoPart, "fit" | "motion">): boolean {
  return part.motion === "auto" || part.motion === "in" || part.motion === "out" || (part.fit === "fill" && part.motion !== "pan");
}
