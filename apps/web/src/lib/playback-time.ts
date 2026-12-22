/**
 * The editor's clock: one way to write a moment of a video everywhere (the playback bar, the
 * timeline, the panels). Minutes, seconds and tenths with a comma, as Indonesian writes decimals.
 * A moment is "0:04,2" (`clockLabel`); a length is "4,2 dtk" (`secondsLabel`).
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

/** A length: "4,5 dtk"; `signed` for a shift ("+0,5 dtk"). */
export function secondsLabel(seconds: number, signed = false): string {
  const value = Number.isFinite(seconds) ? Math.round(seconds * 10) / 10 : 0;
  return `${signed && value > 0 ? "+" : ""}${(value === 0 ? 0 : value).toFixed(1).replace(".", ",")} dtk`;
}

/**
 * A moment as a field shows it: `clockLabel`, with the hundredths a subtitle's time may have
 * ("0:12,34"), so the field never hides what is stored.
 */
export function clockInput(seconds: number): string {
  const hundredths = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 100) : 0;
  if (hundredths % 10 === 0) return clockLabel(hundredths / 100);
  const minutes = Math.floor(hundredths / 6000), rest = hundredths - minutes * 6000;
  return `${minutes}:${String(Math.floor(rest / 100)).padStart(2, "0")},${String(rest % 100).padStart(2, "0")}`;
}

/** What a person types for a moment: "0:12,3", "1:05", "12,3", "12.3" or "90" (seconds). Null when it is not one. */
export function parseClock(text: string): number | null {
  const match = /^(?:(\d{1,3}):)?(\d{1,4}(?:[.,]\d{0,3})?|[.,]\d{1,3})$/.exec(text.trim().replace(/\s*(dtk|detik)$/i, ""));
  if (!match) return null;
  const seconds = Number(match[2].replace(",", "."));
  // With minutes in front, the seconds are a clock's: 1:75 is a slip, not 2:15.
  if (match[1] !== undefined && seconds >= 60) return null;
  return Math.round((Number(match[1] ?? 0) * 60 + seconds) * 100) / 100;
}
