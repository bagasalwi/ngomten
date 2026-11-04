import { describe, expect, test } from "bun:test";
import { needsTidy, realWordSpans, spokenDuration, tidyTimedLines } from "../packages/shared/src/timed-tidy";

/** Subtitle lines rebuilt from whisper's word timings: stretched words capped, piles spread, phrases split at pauses. */
const w = (text: string, start: number, end: number) => ({ text, start, end });

describe("tidyTimedLines", () => {
  test("a word stretched over silence ends when it can have been said; the line holds briefly, never into the next", () => {
    // whisper.cpp: "son" 8.7–11.0 s, then the next segment starts at 11.0.
    const lines = [
      { start: 5.59, end: 11, text: "to accept Thomas as my son", words: [w("to", 5.6, 5.9), w("accept", 6, 7.3), w("Thomas", 7.3, 8.5), w("as", 8.5, 8.6), w("my", 8.6, 8.7), w("son", 8.7, 11)] },
      { start: 11, end: 12.86, text: "it would be", words: [w("it", 11, 12.5), w("would", 12.5, 12.7), w("be", 12.7, 12.9)] },
    ];
    expect(needsTidy(lines)).toBe(true);
    const son = realWordSpans(lines[0]).at(-1)!;
    expect(son.end).toBeCloseTo(8.7 + spokenDuration("son"), 1);
    const tidy = tidyTimedLines(lines);
    expect(tidy[0].text).toBe("to accept Thomas as my son");
    // Ends 0.45 s after "son", not at 11.0.
    expect(tidy[0].end).toBeLessThan(10);
    expect(tidy[0].end).toBeGreaterThan(9);
    // "it" 11–12.5 is stretched too: the line ends after "be" was said.
    expect(tidy[1].start).toBe(11);
  });

  test("words piled on one timestamp are spread over their segment by letters", () => {
    const line = { start: 38.82, end: 41.75, text: "I said who have you lost I", words: [w("I", 38.8, 38.8), w("said", 38.8, 38.8), w("who", 38.8, 38.8), w("have", 38.8, 38.8), w("you", 38.8, 38.8), w("lost", 38.8, 38.8), w("I", 38.8, 38.8)] };
    const spans = realWordSpans(line);
    expect(spans[0].start).toBe(38.82);
    expect(spans.at(-1)!.start).toBeGreaterThan(41);
    expect(spans.every((word, i) => i === 0 || word.start >= spans[i - 1].end)).toBe(true);
  });

  test("new lines at pauses, sentence ends and when a line gets long; lines without words stay", () => {
    const lines = [
      { start: 0, end: 10, text: "a wound that could never heal the loss that no soul was ever meant to bear", words: [
        w("a", 0, 0.2), w("wound", 0.2, 0.6), w("that", 0.6, 0.9), w("could", 0.9, 1.3), w("never", 1.3, 1.7), w("heal.", 1.7, 2.1),
        w("the", 2.2, 2.4), w("loss", 2.4, 2.8), w("that", 2.8, 3.0), w("no", 3.0, 3.2), w("soul", 3.2, 3.6), w("was", 3.6, 3.8), w("ever", 3.8, 4.1),
        w("meant", 5.0, 5.4), w("to", 5.4, 5.5), w("bear", 5.5, 5.9),
      ] },
      { start: 12, end: 14, text: "tanpa timing kata" },
    ];
    const tidy = tidyTimedLines(lines);
    expect(tidy.map((line) => line.text)).toEqual(["a wound that could never heal.", "the loss that no soul was ever", "meant to bear", "tanpa timing kata"]);
    expect(tidy[1].start).toBe(2.2);
    expect(tidy[2].start).toBe(5);
    expect(tidy[3]).toEqual(lines[1]);
    expect(needsTidy([{ start: 0, end: 1, text: "x", words: [w("x", 0, 0.3)] }])).toBe(false);
  });
});
