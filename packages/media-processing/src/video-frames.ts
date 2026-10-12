/**
 * Representative still frames from a source video, used to fill empty image slots of
 * carousels and single images made from a video link.
 *
 * The video is split into `count` equal windows (skipping the first and last 8%, where
 * logos, black frames and end cards live). ffmpeg's `thumbnail` filter then picks the most
 * representative frame of each window, which avoids fades, black frames and motion blur.
 */
export interface FramePlan {
  /** Window start in seconds. */
  start: number;
  /** Window length in seconds. */
  length: number;
}

export function planFrameWindows(durationSeconds: number, count = 4): FramePlan[] {
  const duration = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0;
  if (duration <= 0 || count <= 0) return [{ start: 0, length: 2 }];
  const margin = duration >= 6 ? duration * 0.08 : 0;
  const usable = Math.max(0.5, duration - margin * 2);
  const frames = duration < 4 ? 1 : count;
  const length = usable / frames;
  return Array.from({ length: frames }, (_, index) => ({
    start: Number((margin + index * length).toFixed(3)),
    length: Number(Math.max(0.5, length).toFixed(3)),
  }));
}

/**
 * ffmpeg args that write the most representative frame of one window as a JPEG (max 1920 px wide).
 * `crop` ("w:h:x:y" from cropdetect) removes letterbox bars baked into the source.
 */
export function frameExtractArgs(input: string, window: FramePlan, output: string, fps = 30, crop?: string): string[] {
  // `thumbnail=n` compares n consecutive frames; cap it so memory stays small on long windows.
  const batch = Math.max(2, Math.min(150, Math.round(window.length * fps)));
  const cropFilter = crop && /^\d+:\d+:\d+:\d+$/.test(crop) ? `crop=${crop},` : "";
  return [
    "-y", "-hide_banner", "-loglevel", "error",
    "-ss", String(window.start), "-t", String(window.length), "-i", input,
    "-vf", `${cropFilter}thumbnail=${batch},scale='min(1920,iw)':-2`,
    "-frames:v", "1", "-q:v", "3", output,
  ];
}

/** ffmpeg args that sample a stretch of video with cropdetect (result is printed to stderr). */
export function cropDetectArgs(input: string, start: number, length = 6): string[] {
  return ["-hide_banner", "-ss", String(start), "-t", String(length), "-i", input, "-vf", "cropdetect=limit=24:round=2:reset=0", "-an", "-f", "null", "-"];
}

/**
 * The crop to apply, from cropdetect's stderr: the last reported rectangle, kept only when it
 * removes real bars (at least 4% of the width or height) and leaves a sensible picture.
 */
export function parseCropDetect(stderr: string, width?: number, height?: number): string | undefined {
  const matches = [...stderr.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
  const last = matches.at(-1);
  if (!last) return undefined;
  const [w, h, x, y] = last.slice(1).map(Number);
  if (w < 64 || h < 64) return undefined;
  if (width && height && w >= width * 0.96 && h >= height * 0.96) return undefined;
  return `${w}:${h}:${x}:${y}`;
}
