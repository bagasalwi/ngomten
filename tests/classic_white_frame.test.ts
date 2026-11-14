import { describe, expect, test } from "bun:test";
import { resolveNewsRender } from "../apps/video-renderer/src/news-overlay";
import { classicWhiteCopyTop, classicWhiteFrame, classicWhiteMediaBox } from "../packages/template-engine/src";
import { MOKULTUR } from "./helpers/mokultur-brand";

const render = (config: Record<string, any>) => resolveNewsRender(config as any, "Reel", "tmpl_mokultur_white_reels", MOKULTUR);

describe("Classic White: the frame that is rendered", () => {
  test("9:16 is 1080 x 1920 with the video at 360, as before", () => {
    expect(classicWhiteFrame({})).toEqual({ width: 1080, height: 1920, mediaTop: 360 });
    const r = render({ layoutStyle: "mokultur-white", aspectRatio: "9:16", width: 1080, height: 1920 });
    expect([r.width, r.height, r.videoTop]).toEqual([1080, 1920, 360]);
  });
  test("4:5 is rendered 1080 x 1350, whatever size the output stored when it was made", () => {
    const r = render({ layoutStyle: "mokultur-white", aspectRatio: "4:5", width: 1080, height: 1920 });
    expect([r.width, r.height]).toEqual([1080, 1350]);
  });
  test("in 4:5 the video starts higher, and the texts follow it", () => {
    const config = { layoutStyle: "mokultur-white", aspectRatio: "4:5", mediaOffsetY: 40 };
    expect(render(config).videoTop).toBe(240);
    expect(classicWhiteMediaBox(config).top).toBe(240);
    expect(classicWhiteCopyTop(config)).toBe(240 + 650 + 24);
  });
  test("1:1 is not a Classic White frame: it stays 9:16", () => {
    const r = render({ layoutStyle: "mokultur-white", aspectRatio: "1:1" });
    expect([r.width, r.height, r.videoTop]).toEqual([1080, 1920, 360]);
  });
  test("the other news reels are rendered 9:16 whatever ratio is stored", () => {
    for (const layoutStyle of ["headline-top", "breaking-bottom", "split", "cinematic"]) {
      const r = render({ layoutStyle, aspectRatio: "4:5" });
      expect([r.width, r.height, r.videoTop]).toEqual([1080, 1920, 360]);
    }
  });
});
