import { toWallTime } from "@ngomten/shared/src/timezone";

/** A moment as a datetime-local field shows it ("2026-12-22T19:00"), in the app's zone whatever the browser's. */
export const scheduleInput = (value: string | number | Date | null, zone: string): string =>
  value === null || value === "" ? "" : new Date(toWallTime(new Date(value), zone)).toISOString().slice(0, 16);

/** The quick choices under a schedule field, counted from the moment they are pressed. */
export const SCHEDULE_SHORTCUTS = [{ label: "+30 menit", minutes: 30 }, { label: "+1 jam", minutes: 60 }, { label: "+2 jam", minutes: 120 }];
export const scheduleIn = (minutes: number, zone: string, now = Date.now()): string => scheduleInput(now + minutes * 60_000, zone);
