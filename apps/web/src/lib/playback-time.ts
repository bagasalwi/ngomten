/**
 * The editor's clock: one way to write a moment of a video everywhere (the playback bar, the
 * timeline, the panels). Minutes, seconds and tenths with a comma, as Indonesian writes decimals.
 */

/** "0:04,2" for 4.2 seconds; "1:05,0" for 65. Anything that is not a moment reads as the start. */
export function clockLabel(seconds: number): string {
  const tenths = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 10) : 0;
  const minutes = Math.floor(tenths / 600);
  const rest = tenths - minutes * 600;
  return `${minutes}:${String(Math.floor(rest / 10)).padStart(2, "0")},${rest % 10}`;
}

/** "0:04,2 / 0:31,0": where the video is and how long it is (the position never reads past the end). */
export function playbackLabel(time: number, duration: number): string {
  const end = Number.isFinite(duration) && duration > 0 ? duration : 0;
  return `${clockLabel(Math.min(Number.isFinite(time) ? time : 0, end))} / ${clockLabel(end)}`;
}
