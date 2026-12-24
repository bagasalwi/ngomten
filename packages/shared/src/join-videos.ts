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
