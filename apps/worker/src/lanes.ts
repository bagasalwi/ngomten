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
export const MEDIA_LANE_TYPES: string[] = [JobType.MEDIA_TRANSCRIBE, JobType.MEDIA_IMPORT];

export function workerLanes(separateMediaLane: boolean): WorkerLane[] {
  if (!separateMediaLane) return [{ name: "main", bootstrap: true }];
  return [
    { name: "main", exclude: MEDIA_LANE_TYPES, bootstrap: true },
    { name: "media", include: MEDIA_LANE_TYPES },
  ];
}
