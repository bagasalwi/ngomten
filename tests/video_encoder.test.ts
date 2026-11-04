import { describe, expect, test } from "bun:test";
import { translateEncodeArgs } from "../packages/shared/src/video-encoder";
import { safeArgs } from "../apps/render-node/src/main";
import { benchVariants, fitForeground } from "../apps/web/scripts/render-node-bench";

const reel = ["-y", "-i", "in/media.mp4", "-i", "work/overlay.png", "-filter_complex", "[0:v][1:v]overlay[out]", "-map", "[out]", "-map", "0:a?",
  "-t", "10", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "work/final.mp4"];

describe("GPU encoder translation (stage 2)", () => {
  test("x264 and commands without libx264 stay as they are", () => {
    expect(translateEncodeArgs(reel, "x264")).toBe(reel);
    const cover = ["-y", "-i", "in/a.mp4", "-frames:v", "1", "-q:v", "2", "work/c.jpg"];
    expect(translateEncodeArgs(cover, "amf")).toBe(cover);
  });

  test("AMF: codec, quality from the preset, constant QP from the CRF; everything else kept", () => {
    const out = translateEncodeArgs(reel, "amf");
    expect(out.slice(out.indexOf("-c:v"), out.indexOf("-c:v") + 10)).toEqual(["-c:v", "h264_amf", "-quality", "quality", "-rc", "cqp", "-qp_i", "22", "-qp_p", "22"]);
    expect(out).not.toContain("-preset");
    expect(out).not.toContain("-crf");
    expect(out.at(-1)).toBe("work/final.mp4");
    expect(out).toContain("[0:v][1:v]overlay[out]");
    expect(translateEncodeArgs(reel.map((a) => (a === "medium" ? "veryfast" : a)), "amf")).toContain("balanced");
  });

  test("NVENC and Quick Sync get their own options", () => {
    expect(translateEncodeArgs(reel, "nvenc")).toEqual(expect.arrayContaining(["h264_nvenc", "-cq", "23", "-b:v", "0"]));
    expect(translateEncodeArgs(reel, "qsv")).toEqual(expect.arrayContaining(["h264_qsv", "-global_quality", "22"]));
  });

  test("hwaccel goes before video inputs only", () => {
    const out = translateEncodeArgs(reel, "amf", { qpOffset: 2, hwaccel: "d3d11va" });
    expect(out.slice(1, 5)).toEqual(["-hwaccel", "d3d11va", "-i", "in/media.mp4"]);
    expect(out[out.indexOf("work/overlay.png") - 2]).not.toBe("d3d11va");
  });

  test("the translated command and every bench variant pass the render node's allowlist", () => {
    expect(safeArgs(translateEncodeArgs(reel, "amf"))).toBe(true);
    expect(safeArgs(translateEncodeArgs(reel, "nvenc"))).toBe(true);
    for (const variant of benchVariants(30, { width: 1280, height: 720 })) expect([variant.name, safeArgs(variant.args)]).toEqual([variant.name, true]);
    // A device path stays refused.
    expect(safeArgs(["-init_hw_device", "vaapi=va:/dev/dri/renderD128", "-i", "in/a.mp4", "work/o.mp4"])).toBe(false);
  });

  test("foreground fit for the Vulkan variant", () => {
    expect(fitForeground(1280, 720)).toEqual([1620, 910]);
    expect(fitForeground(1080, 1920)).toEqual([1620, 2880]);
  });
});
