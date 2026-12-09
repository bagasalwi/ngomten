import { describe, expect, it } from "bun:test";
import { withCurrentTemplateKeys } from "./helpers/legacy-sql";
import { readFileSync } from "node:fs";
import {
  CLEAN_REELS_ID, CLEAN_REELS_SLUG, CLEAN_REEL_FORMATS, cleanReelFilter, cleanReelFrame, cleanReelVideoBox, isCleanReel, renderCleanReelHtml, resolveCleanReel,
  templateIdForSlug, templateRegistry, validateCleanReel,
} from "../packages/template-engine/src";
import { cleanReelFfmpegArgs } from "../apps/video-renderer/src/clean-reel";

describe("Kutipan + Gambar as a reel", () => {
  it("is a 9:16 video template of the bank, enabled for Mokultur by 0043", () => {
    expect(templateRegistry.get(CLEAN_REELS_ID)).toMatchObject({ slug: CLEAN_REELS_SLUG, type: "video", dimensions: { width: 1080, height: 1920 } });
    expect(templateIdForSlug(CLEAN_REELS_SLUG)).toBe(CLEAN_REELS_ID);
    expect(isCleanReel(CLEAN_REELS_SLUG) && isCleanReel(CLEAN_REELS_ID) && !isCleanReel("classic-white")).toBe(true);
    const sql = withCurrentTemplateKeys(readFileSync("packages/database/drizzle/0043_kutipan_reels.sql", "utf8"));
    expect(sql).toContain("'layoutStyle', 'kutipan-reels'");
    expect(sql).toContain("JOIN `workspaces` `w` ON `w`.`id` = 'ws_mokultur'");
  });

  it("fills its design with Kutipan's defaults and keeps values in range", () => {
    expect(resolveCleanReel({})).toMatchObject({ layoutStyle: CLEAN_REELS_SLUG, backgroundColor: "#FFFFFF", quoteMarks: true, mediaShape: "16:9", mediaTop: 860, mediaHeight: 512, mediaRadius: 20, mediaFit: "cover" });
    // A height someone changed before the shape choice stays ("free").
    expect(resolveCleanReel({ mediaHeight: 700 }).mediaShape).toBe("free");
    expect(validateCleanReel({ mediaShape: "kotak" })).toBe("Bentuk video tidak dikenal.");
    expect(resolveCleanReel({ mediaHeight: 5000, logoVariant: "lain", backgroundColor: "merah" })).toMatchObject({ mediaHeight: 1000, logoVariant: "mokultur", backgroundColor: "#FFFFFF" });
    expect(validateCleanReel({ mediaTop: 760, mediaHeight: 512, quoteMarks: false })).toBeNull();
    expect(validateCleanReel({ mediaHeight: 50 })).toBe("Tinggi video harus 300–1000.");
    expect(validateCleanReel({ backgroundColor: "red" })).toContain("hex");
    expect(validateCleanReel({ mediaTop: 1100, mediaHeight: 1000 })).toContain("terlalu bawah");
  });

  it("puts the video in a fixed box (even sizes) and rounds it with a mask", () => {
    expect(cleanReelVideoBox({})).toEqual({ x: 86, y: 860, w: 908, h: 510, radius: 20, fx: 50, fy: 50, fit: "cover" });
    const { graph, mask } = cleanReelFilter({ mediaFocusX: 30 });
    expect(mask).toBe(true);
    expect(graph).toContain("crop=908:510:(iw-908)*0.3000");
    expect(graph).toContain("[under][vid]overlay=86:860");
    expect(cleanReelFilter({ mediaRadius: 0 }).mask).toBe(false);
    const args = cleanReelFfmpegArgs("/in.mp4", true, { under: "/u.png", over: "/o.png", mask: "/m.png" }, "/out.mp4", {}, 12.5, 20, "veryfast");
    // Inputs in the graph's order: media, under, over, mask (after the usual resource limits).
    expect(args.flatMap((arg, i) => (args[i - 1] === "-i" ? [arg] : []))).toEqual(["/in.mp4", "/u.png", "/o.png", "/m.png"]);
    expect(args).toContain("12.5");
  });

  it("shapes the box 16:9, like the video itself (centred, as large as fits) or to a set height", () => {
    const vertical = { width: 1080, height: 1920 };
    expect(cleanReelVideoBox({ mediaShape: "original", mediaTop: 600 }, vertical)).toMatchObject({ x: 323, y: 600, w: 434, h: 770 });
    expect(cleanReelVideoBox({ mediaShape: "original" }, { width: 1920, height: 1080 })).toMatchObject({ w: 906, h: 510 });
    // Without the media's size the box stays 16:9; "free" takes the height.
    expect(cleanReelVideoBox({ mediaShape: "original" }, null)).toMatchObject({ x: 86, w: 908, h: 510 });
    expect(cleanReelVideoBox({ mediaShape: "free", mediaHeight: 700 })).toMatchObject({ w: 908, h: 700 });
    // The render captures the same box: the frame and the caption follow it.
    const over = renderCleanReelHtml({ config: { mediaShape: "original", mediaTop: 600, mediaBorder: 4, subtitle: "Keterangan" }, part: "over", media: vertical });
    expect(over).toContain(`left:${+(323 / 10.8).toFixed(4)}cqw;top:${+(600 / 10.8).toFixed(4)}cqw;width:${+(434 / 10.8).toFixed(4)}cqw;height:${+(770 / 10.8).toFixed(4)}cqw`);
    expect(cleanReelFilter({ mediaShape: "original", mediaTop: 600 }, vertical).graph).toContain("[under][vid]overlay=323:600");
  });

  it("draws the page colour under the video and everything else over it", () => {
    const config = { headline: "Kalau **dekat** itu gampang", subtitle: "Source : BLEACH", source: "© Tite Kubo", category: "Kata Mereka", backgroundColor: "#FFF8E7" };
    const under = renderCleanReelHtml({ config, part: "under" });
    expect(under).toContain('<main data-design="clean-reel" style="background:#FFF8E7">');
    expect(under).not.toContain("Kalau");
    const over = renderCleanReelHtml({ config, part: "over", logoUrl: "/logo.png" });
    expect(over).toContain('style="background:transparent"');
    expect(over).toContain('<span class="mark">“</span>Kalau <strong>dekat</strong> itu gampang');
    expect(over).toContain('<p class="caption">Source : BLEACH</p>');
    expect(over).toContain('<p class="credit">© Tite Kubo</p>');
    expect(over).toContain('<span class="tag">Kata Mereka</span>');
    expect(over).not.toContain(`class="vbox vbox--still"`);
    expect(renderCleanReelHtml({ config: { ...config, quoteMarks: false }, part: "over" })).not.toContain('class="mark"');
    // A frame is drawn over the video's edge; the gallery shows a still in the box.
    expect(renderCleanReelHtml({ config: { ...config, mediaBorder: 6 }, part: "over" })).toContain("box-shadow:inset 0 0 0 0.5556cqw #141414");
    expect(renderCleanReelHtml({ config, part: "all", posterUrl: "/still.jpg" })).toContain('<img src="/still.jpg"');
  });

  it("also makes a 4:5 feed video with its own video position (9:16 keeps its own)", () => {
    expect(CLEAN_REEL_FORMATS).toEqual(["9:16", "4:5"]);
    expect(resolveCleanReel({})).toMatchObject({ aspectRatio: "9:16", width: 1080, height: 1920 });
    expect(resolveCleanReel({ aspectRatio: "4:5", mediaTop: 1000 })).toMatchObject({ aspectRatio: "4:5", width: 1080, height: 1350, mediaTop: 1000, mediaTop45: 580 });
    // Anything else (a 1:1 left from a news reel) is the 9:16 frame.
    expect(cleanReelFrame({ aspectRatio: "1:1" }).height).toBe(1920);
    // The 16:9 box at the 4:5 position; switching back finds 9:16's position untouched.
    expect(cleanReelVideoBox({ aspectRatio: "4:5", mediaTop: 1000 })).toMatchObject({ x: 86, y: 580, w: 908, h: 510 });
    expect(cleanReelVideoBox({ aspectRatio: "9:16", mediaTop: 1000, mediaTop45: 400 })).toMatchObject({ y: 1000 });
    expect(cleanReelFilter({ aspectRatio: "4:5", mediaTop45: 640 }).graph).toContain("[under][vid]overlay=86:640");
    // A set height stops 112 px above the text line (the caption fits on the 1350 px page).
    expect(cleanReelVideoBox({ aspectRatio: "4:5", mediaShape: "free", mediaHeight: 1000 })).toMatchObject({ y: 580, h: 598 });
    // A vertical video as large as fits above the caption.
    expect(cleanReelVideoBox({ aspectRatio: "4:5", mediaShape: "original", mediaTop45: 400 }, { width: 1080, height: 1920 })).toMatchObject({ y: 400, w: 416, h: 740 });
    expect(validateCleanReel({ aspectRatio: "4:5", mediaTop45: 900 })).toBe("Posisi video (4:5) harus 360–700.");
    expect(validateCleanReel({ aspectRatio: "4:5", mediaShape: "free", mediaHeight: 1000 })).toBeNull();
    const html = renderCleanReelHtml({ config: { aspectRatio: "4:5", headline: "Kutipan", subtitle: "Keterangan" }, part: "over", logoUrl: "/logo.png" });
    expect(html).toContain("aspect-ratio:1080/1350");
    expect(html).toContain(`class="logos" style="top:${+(96 / 10.8).toFixed(4)}cqw`);
    // The caption runs from under the box (580 + 510 + 32) down to y 1290.
    expect(html).toContain(`top:${+(1122 / 10.8).toFixed(4)}cqw;height:${+(168 / 10.8).toFixed(4)}cqw`);
  });

  it("marks its parts for click-to-edit in the editor preview only", () => {
    const config = { headline: "Kutipan", category: "Kata Mereka", subtitle: "Keterangan" };
    const preview = renderCleanReelHtml({ config, part: "over", hitTargets: true, logoUrl: "/logo.png" });
    expect(preview).toContain('<main data-design="clean-reel" data-preview-task="warna"');
    expect(preview).toContain('<span class="tag" data-preview-task="kategori">Kata Mereka</span>');
    expect(preview).toContain('<div class="vbox" data-preview-task="media" style="left:');
    // The quote, logo, caption and credit use the shared class names (.headline, .logos, .caption, .credit).
    expect(preview).toContain('class="quote headline"');
    const render = renderCleanReelHtml({ config, part: "over", logoUrl: "/logo.png" });
    expect(render).not.toContain("data-preview-task");
    expect(renderCleanReelHtml({ config, part: "under", hitTargets: true })).not.toContain("data-preview-task");
  });
});
