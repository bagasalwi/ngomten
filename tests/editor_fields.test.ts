import { describe, expect, test } from "bun:test";
import { bounded, numberText, parseNumber, stepDecimals } from "../apps/web/src/lib/number-text";
import { clockInput, clockLabel, parseClock, secondsLabel } from "../apps/web/src/lib/playback-time";
import { PHOTO_TITLE_RANGE, REELS_TITLE_RANGE, applyTextStyle, normalizeTextStyles, textStyleOf, usesTextStyle } from "../apps/web/src/lib/text-styles";

describe("numbers in the panels", () => {
  test("a comma for decimals, no trailing zeros, a plus on a shift", () => {
    expect(numberText(1.14, 2)).toBe("1,14");
    expect(numberText(1.1, 2)).toBe("1,1");
    expect(numberText(64)).toBe("64");
    expect(numberText(12, 0, true)).toBe("+12");
    expect(numberText(-12, 0, true)).toBe("-12");
    expect(numberText(-0.04, 1, true)).toBe("0");
    expect(numberText(0.8 * 100)).toBe("80");
    expect(numberText(1.1 * 100)).toBe("110");
  });

  test("what people type is read with a comma or a dot, with or without its unit", () => {
    expect(parseNumber("1,14")).toBe(1.14);
    expect(parseNumber(" 1.14 ")).toBe(1.14);
    expect(parseNumber("80%")).toBe(80);
    expect(parseNumber("64 px")).toBe(64);
    expect(parseNumber("−12")).toBe(-12);
    expect(parseNumber("+12")).toBe(12);
    expect(parseNumber(",5")).toBe(0.5);
    for (const text of ["", "-", "abc", "1,2,3", "12a", "1e3", "Infinity"]) expect(parseNumber(text)).toBeNull();
  });

  test("a step says how many decimals its numbers have", () => {
    expect([1, 5, 0.1, 0.05, 0.02, 0.5].map(stepDecimals)).toEqual([0, 0, 1, 2, 2, 1]);
  });

  test("a typed number stops at the ends and keeps its place between the slider's steps", () => {
    expect(bounded(65, 36, 90)).toBe(65);
    expect(bounded(500, 36, 90)).toBe(90);
    expect(bounded(0.834, 0.4, 1.6, 2)).toBe(0.83);
  });
});

describe("moments and lengths", () => {
  test("a field shows a moment like the timeline, and the hundredths a subtitle has", () => {
    expect(clockInput(12.3)).toBe(clockLabel(12.3));
    expect(clockInput(12.34)).toBe("0:12,34");
    expect(clockInput(65.05)).toBe("1:05,05");
    expect(clockInput(0)).toBe("0:00,0");
  });

  test("every way people write a moment is taken", () => {
    expect(parseClock("0:12,3")).toBe(12.3);
    expect(parseClock("0:12.34")).toBe(12.34);
    expect(parseClock("1:05")).toBe(65);
    expect(parseClock("12,3")).toBe(12.3);
    expect(parseClock("90")).toBe(90);
    expect(parseClock("4,5 dtk")).toBe(4.5);
    for (const text of ["", "1:75", "abc", "-3", "1:2:3", "1:", ":5"]) expect(parseClock(text)).toBeNull();
  });

  test("what a field shows reads back as the same moment", () => {
    for (const seconds of [0, 0.1, 9.99, 12.34, 59.95, 60, 125.5, 179.99]) expect(parseClock(clockInput(seconds))).toBe(seconds);
  });

  test("a length has its unit, a shift its sign", () => {
    expect(secondsLabel(4.5)).toBe("4,5 dtk");
    expect(secondsLabel(0.5, true)).toBe("+0,5 dtk");
    expect(secondsLabel(-0.5, true)).toBe("-0,5 dtk");
    expect(secondsLabel(0, true)).toBe("0,0 dtk");
  });
});

describe("one list of title styles for every editor", () => {
  const photo = { headlineSize: 120, headlineColor: "#101010", headlineLineHeight: 1.8, headlineLetterSpacing: 6 };

  test("a large photo title is saved as it is and brought into the Reels sliders when used there", () => {
    const style = textStyleOf(photo, "Besar")!;
    expect(style).toMatchObject(photo);
    expect(applyTextStyle(style, PHOTO_TITLE_RANGE)).toEqual(photo);
    expect(applyTextStyle(style, REELS_TITLE_RANGE)).toEqual({ headlineSize: 90, headlineColor: "#101010", headlineLineHeight: 1.6, headlineLetterSpacing: 4 });
  });

  test("a style shows as in use in the editor that had to shrink it", () => {
    const style = textStyleOf(photo, "Besar")!;
    expect(usesTextStyle({ ...applyTextStyle(style, REELS_TITLE_RANGE) }, style, REELS_TITLE_RANGE)).toBe(true);
    expect(usesTextStyle({ ...photo, headlineSize: 100 }, style, PHOTO_TITLE_RANGE)).toBe(false);
  });

  test("the server keeps a photo's size", () => {
    expect(normalizeTextStyles({ styles: [{ name: "Besar", ...photo }] })[0]).toMatchObject(photo);
  });
});

test("a dot between thousands is not a decimal point where the field has no decimals", () => {
  expect(parseNumber("1.080", 0)).toBe(1080);
  expect(parseNumber("1.080 px", 0)).toBe(1080);
  expect(parseNumber("1.5", 0)).toBe(1.5);
  expect(parseNumber("1.125", 2)).toBe(1.125);
  expect(parseNumber("1.080")).toBe(1.08);
});
