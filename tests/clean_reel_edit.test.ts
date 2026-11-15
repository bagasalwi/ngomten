import { expect, test } from "bun:test";
import { cleanReelMovePatch, cleanReelTop } from "../apps/web/src/lib/clean-reel-edit";

test("the video box of a 9:16 Kutipan reel moves its own top", () => {
  expect(cleanReelTop({})).toBe(860);
  expect(cleanReelMovePatch({}, 860, -100)).toEqual({ mediaTop: 760 });
});

test("the 4:5 frame keeps a position of its own", () => {
  const config = { aspectRatio: "4:5", mediaTop: 900, mediaTop45: 500 };
  expect(cleanReelTop(config)).toBe(500);
  expect(cleanReelMovePatch(config, 500, 60)).toEqual({ mediaTop45: 560 });
});

test("the box stays inside the room the template leaves for it", () => {
  expect(cleanReelMovePatch({}, 860, -2000)).toEqual({ mediaTop: 420 });
  expect(cleanReelMovePatch({}, 860, 2000)).toEqual({ mediaTop: 1100 });
  expect(cleanReelMovePatch({ aspectRatio: "4:5" }, 580, 2000)).toEqual({ mediaTop45: 700 });
});

test("the top lands on an even row, as the render overlays the video", () => {
  expect(cleanReelMovePatch({}, 860, 33.4)).toEqual({ mediaTop: 894 });
  expect(cleanReelMovePatch({}, 860, -0.6)).toEqual({ mediaTop: 860 });
});
