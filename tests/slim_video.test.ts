import { describe, expect, test } from "bun:test";
import { slimKey, slimVideoArgs } from "../apps/worker/src/slim-video";

describe("Perkecil ke 720p", () => {
  test("the copy sits next to the original as -720p.mp4", () => {
    expect(slimKey("content/cnt_1/source/clip.mov")).toBe("content/cnt_1/source/clip-720p.mp4");
    expect(slimKey("content/cnt_1/source/clip")).toBe("content/cnt_1/source/clip-720p.mp4");
  });

  test("ffmpeg scales the shorter side to 720 without upscaling, H.264 + AAC with faststart", () => {
    const args = slimVideoArgs("/in.mp4", "/out.mp4");
    expect(args.slice(0, 1)).toEqual(["-y"]);
    expect(args).toContain("/in.mp4");
    expect(args.at(-1)).toBe("/out.mp4");
    expect(args[args.indexOf("-vf") + 1]).toBe("scale=w='if(gt(iw,ih),-2,min(720,iw))':h='if(gt(iw,ih),min(720,ih),-2)'");
    expect(args[args.indexOf("-c:v") + 1]).toBe("libx264");
    expect(args).toContain("+faststart");
  });
});
