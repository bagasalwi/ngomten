import { expect, test } from "bun:test";
import { QueuePollSchedule } from "../apps/worker/src/polling";

test("idle polling backs off to the cap and resets as soon as work is found", () => {
  const schedule = new QueuePollSchedule(2000, 10000);
  expect([schedule.next(false), schedule.next(false), schedule.next(false), schedule.next(false), schedule.next(false)])
    .toEqual([2000, 4000, 8000, 10000, 10000]);
  expect(schedule.next(true)).toBe(0);
  expect(schedule.next(false)).toBe(2000);
});

test("invalid configuration cannot produce a busy polling loop", () => {
  const schedule = new QueuePollSchedule(Number.NaN, -1);
  expect(schedule.next(false)).toBe(2000);
  for (let i = 0; i < 20; i++) expect(schedule.next(false)).toBeGreaterThan(0);
});

test("a configured base interval above the idle cap remains respected", () => {
  const schedule = new QueuePollSchedule(20000, 10000);
  expect(schedule.next(false)).toBe(20000);
  expect(schedule.next(false)).toBe(20000);
});
