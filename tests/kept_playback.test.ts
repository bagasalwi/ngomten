import { describe, expect, test } from "bun:test";
import { inKept, intoKept, keptPlayer, reelClock, sourceClock } from "../apps/web/src/lib/kept-playback";

/** Playback inside the kept part of a video (Potong video, Belah klip), in the previews of every reel design. */
const cut = { start: 5, end: 15, duration: 10 };
const whole = { start: 0, end: 30, duration: 30 };
const pieces = { start: 0, end: 15, duration: 8, pieces: [{ start: 10, end: 15 }, { start: 0, end: 3 }] };

describe("one kept part", () => {
  test("past the cut's end it goes back to its start", () => {
    const player = keptPlayer();
    expect(player.next(5, cut, 30)).toBeNull();
    expect(player.next(4.98, cut, 30)).toBeNull();
    expect(player.next(14.9, cut, 30)).toBeNull();
    expect(player.next(15, cut, 30)).toBe(5);
    expect(player.next(15.2, cut, 30)).toBe(5);
  });
  test("a whole video loops by itself; one longer than a reel loops at the reel's length", () => {
    expect(keptPlayer().next(30, whole, 30)).toBeNull();
    expect(keptPlayer().next(180.1, { start: 0, end: 180, duration: 180 }, 300)).toBe(0);
  });
  test("Reels Card reads 180 seconds of a longer video: past them it starts over, though the video goes on", () => {
    const first = { start: 0, end: 180, duration: 180 }, player = keptPlayer();
    // The length to pass is the file's, not the 180 seconds the design uses.
    expect(player.next(180.2, first, 300)).toBe(0);
    expect(player.next(0.1, first, 300)).toBeNull();
  });
  test("the video's clock and the reel's clock convert into each other", () => {
    expect([8, 2, 99].map((t) => reelClock(t, cut))).toEqual([3, 0, 10]);
    expect([3, 12].map((t) => sourceClock(t, cut))).toEqual([8, 15]);
    expect(reelClock(8, whole)).toBe(8);
  });
  test("a second outside the kept part moves into it", () => {
    expect([2, 8, 15, 20].map((t) => intoKept(t, cut))).toEqual([5, 8, 15, 15]);
    expect([4.97, 15.04, 4, 16].map((t) => inKept(t, cut))).toEqual([true, true, false, false]);
  });
});

describe("pieces in play order", () => {
  test("each piece hands over to the next, the last one to the first", () => {
    const player = keptPlayer();
    player.moved(10, pieces);
    expect(player.next(12, pieces, 30)).toBeNull();
    expect(player.next(15.02, pieces, 30)).toBe(0);
    expect(player.reel(0.5, pieces)).toBe(5.5);
    expect(player.next(2.9, pieces, 30)).toBeNull();
    expect(player.next(3.01, pieces, 30)).toBe(10);
    expect(player.wrapped).toBe(true);
    expect(player.next(10.1, pieces, 30)).toBeNull();
    expect(player.wrapped).toBe(false);
  });
  test("a piece that continues in the source as another one still ends where it was cut", () => {
    // 0–2, then 4–6, then 2–4: at second 2 the picture goes on into a piece that plays last.
    const mixed = { start: 0, end: 6, duration: 6, pieces: [{ start: 0, end: 2 }, { start: 4, end: 6 }, { start: 2, end: 4 }] };
    const player = keptPlayer();
    player.moved(1, mixed);
    expect(player.next(2.01, mixed, 6)).toBe(4);
    // The video's own end wraps to 0 before anyone looked: still the next piece, not the first.
    expect(player.next(0.1, mixed, 6)).toBe(2);
    expect(player.next(4.02, mixed, 6)).toBe(0);
  });
  test("moving the playhead picks the piece under it; a dropped part gives way to the next picture", () => {
    const player = keptPlayer();
    player.moved(1, pieces);
    expect(player.next(1.2, pieces, 30)).toBeNull();
    expect(player.reel(1.2, pieces)).toBe(6.2);
    expect(intoKept(7, pieces)).toBe(10);
    expect(inKept(7, pieces)).toBe(false);
    // Jumped somewhere else without telling (a native control): the piece there takes over.
    expect(player.next(12, pieces, 30)).toBeNull();
    expect(player.reel(12, pieces)).toBe(2);
  });
});
