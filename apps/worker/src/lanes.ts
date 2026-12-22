import { JobType } from "@ngomten/shared";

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
export const MEDIA_LANE_TYPES: string[] = [JobType.MEDIA_TRANSCRIBE, JobType.MEDIA_IMPORT, JobType.MEDIA_SLIM, JobType.MEDIA_JOIN, JobType.CONTENT_REGENERATE];

/** Social publishing: uploads can take minutes and must never wait behind (or hold up) a render. */
export const SOCIAL_LANE_TYPES: string[] = [JobType.PUBLICATION_INSTAGRAM, JobType.PUBLICATION_FACEBOOK, JobType.PUBLICATION_TIKTOK];

/**
 * Video renders (2 minutes on average, up to 8): their own lane, so a link import, a carousel
 * render or a Bedah never waits behind one. Still one video at a time.
 */
export const RENDER_LANE_TYPES: string[] = [JobType.VIDEO_RENDER];

/** A person waits on "Buat 3 pilihan" in the editor: it never queues behind a render (network-bound, light). */
export const CAPTION_LANE_TYPES: string[] = [JobType.CAPTION_GENERATE];

/**
 * main: everything not claimed by another lane (and the source monitor bootstrap). media: transcription,
 * linked-media imports and slimming (WORKER_MEDIA_LANE=0 folds it into main). render: video renders
 * (WORKER_RENDER_LANE=0 folds it into main). social: publishing. caption, caption-2: AI captions.
 */
export function workerLanes(separateMediaLane: boolean, separateRenderLane = true): WorkerLane[] {
  const own = [...SOCIAL_LANE_TYPES, ...CAPTION_LANE_TYPES, ...(separateMediaLane ? MEDIA_LANE_TYPES : []), ...(separateRenderLane ? RENDER_LANE_TYPES : [])];
  return [
    { name: "main", exclude: own, bootstrap: true },
    ...(separateMediaLane ? [{ name: "media", include: MEDIA_LANE_TYPES }] : []),
    ...(separateRenderLane ? [{ name: "render", include: RENDER_LANE_TYPES }] : []),
    { name: "social", include: SOCIAL_LANE_TYPES },
    // Two caption lanes: a run waits behind at most one other (each takes 15–60 s; they claim with SKIP LOCKED).
    { name: "caption", include: CAPTION_LANE_TYPES },
    { name: "caption-2", include: CAPTION_LANE_TYPES },
  ];
}
