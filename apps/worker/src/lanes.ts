import { JobType } from "@mokusocial/shared";

/**
 * A lane claims only some job types, so a long transcription never holds up renders.
 * The main lane takes everything except `exclude`; the media lane takes only `include`.
 */
export interface WorkerLane {
  name: string;
  include?: string[];
  exclude?: string[];
  /** Only the main lane bootstraps the source monitor poll chain. */
  bootstrap?: boolean;
}

/** Job types that run in their own lane (CPU-heavy, long, and not needed for a render to start). */
export const MEDIA_LANE_TYPES: string[] = [JobType.MEDIA_TRANSCRIBE, JobType.MEDIA_IMPORT, JobType.MEDIA_SLIM];

/** Social publishing: uploads can take minutes and must never wait behind (or hold up) a render. */
export const SOCIAL_LANE_TYPES: string[] = [JobType.PUBLICATION_INSTAGRAM, JobType.PUBLICATION_TIKTOK];

/** A person waits on "Buat 3 pilihan" in the editor: it never queues behind a render (network-bound, light). */
export const CAPTION_LANE_TYPES: string[] = [JobType.CAPTION_GENERATE];

export function workerLanes(separateMediaLane: boolean): WorkerLane[] {
  const caption: WorkerLane = { name: "caption", include: CAPTION_LANE_TYPES };
  const social: WorkerLane = { name: "social", include: SOCIAL_LANE_TYPES };
  if (!separateMediaLane) return [{ name: "main", exclude: [...SOCIAL_LANE_TYPES, ...CAPTION_LANE_TYPES], bootstrap: true }, social, caption];
  return [
    { name: "main", exclude: [...MEDIA_LANE_TYPES, ...SOCIAL_LANE_TYPES, ...CAPTION_LANE_TYPES], bootstrap: true },
    { name: "media", include: MEDIA_LANE_TYPES },
    social,
    caption,
  ];
}
