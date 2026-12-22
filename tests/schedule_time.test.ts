import { expect, test } from "bun:test";
import { fromWallTime } from "../packages/shared/src/timezone";
import { SCHEDULE_SHORTCUTS, scheduleIn, scheduleInput } from "../apps/web/src/lib/schedule-time";

const now = Date.parse("2026-12-22T16:45:40Z"); // 23.45 in Jakarta

test("the shortcuts count from now, in the app's zone, over midnight", () => {
  expect(SCHEDULE_SHORTCUTS.map((item) => [item.label, scheduleIn(item.minutes, "Asia/Jakarta", now)])).toEqual([
    ["+30 menit", "2026-12-23T00:15"],
    ["+1 jam", "2026-12-23T00:45"],
    ["+2 jam", "2026-12-23T01:45"],
  ]);
});

test("the field's value is the same moment again once read back", () => {
  const value = scheduleIn(30, "Asia/Jayapura", now);
  const at = fromWallTime(Date.parse(`${value}:00Z`), "Asia/Jayapura").getTime();
  // The field has no seconds, so the moment is the start of that minute: never more than one early.
  expect(now + 30 * 60_000 - at).toBeGreaterThanOrEqual(0);
  expect(now + 30 * 60_000 - at).toBeLessThan(60_000);
});

test("an existing schedule is shown in the app's zone", () => {
  expect(scheduleInput("2026-12-22T12:00:00Z", "Asia/Jakarta")).toBe("2026-12-22T19:00");
  expect(scheduleInput(null, "Asia/Jakarta")).toBe("");
});
