import { describe, expect, test } from "bun:test";
import { keptJump, reelClock, sourceClock } from "../apps/web/src/lib/kept-playback";

/** Playback inside the kept part of a video (Potong video), in the previews of every reel design. */
describe("playback stays inside the kept part", () => {
  const cut = { start: 5, end: 15, duration: 10, trimmed: true };
  const whole = { start: 0, end: 30, duration: 30, trimmed: false };

  test("past the cut's end, or before its start, it goes back to the start of the kept part", () => {
    expect(keptJump(15, cut, 30)).toBe(5);
    expect(keptJump(22, cut, 30)).toBe(5);
    expect(keptJump(2, cut, 30)).toBe(5);
    expect(keptJump(5, cut, 30)).toBeNull();
    expect(keptJump(4.98, cut, 30)).toBeNull();
    expect(keptJump(14.9, cut, 30)).toBeNull();
  });

  test("a whole video loops by itself; one longer than a reel loops at the reel's length", () => {
    expect(keptJump(29.99, whole, 30)).toBeNull();
    expect(keptJump(30, whole, 30)).toBeNull();
    expect(keptJump(180, { start: 0, end: 180, duration: 180, trimmed: false }, 300)).toBe(0);
  });

  test("the video's clock and the reel's clock convert into each other", () => {
    expect(reelClock(8, cut)).toBe(3);
    expect(reelClock(2, cut)).toBe(0);
    expect(reelClock(99, cut)).toBe(10);
    expect(sourceClock(3, cut)).toBe(8);
    expect(sourceClock(12, cut)).toBe(15);
    expect(reelClock(8, whole)).toBe(8);
  });
});
