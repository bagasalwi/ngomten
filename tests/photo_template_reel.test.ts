import { describe, expect, test } from "bun:test";
import {
  isPhotoReel, PHOTO_REEL_KEYS, PHOTO_REEL_TEMPLATE_ID, photoReelCanvas, photoReelConfigFromPage, photoReelCustomFooter, photoReelDesign,
  photoReelFilter, photoReelMatte, photoReelPlacement, photoReelSlideInput, photoReelStandInSize, RENDER_ONLY_TEMPLATE_IDS, resolvePhotoReel,
  templateRegistry, validatePhotoReel, type PhotoReelSpotCss,
} from "../packages/template-engine/src";

/** Template foto untuk video, step 1: a photo design as a Reel (docs/template-foto-video.md). */
const page = (overrides: Record<string, any> = {}) => photoReelConfigFromPage({ templateId: "tmpl_single_image", templateName: "Berita", outputId: "out_1", slideType: "cover", content: { title: "Judul", image: "ast_photo" }, style: { accent: "#F1FF32" }, ...overrides });
const spot = (overrides: Partial<PhotoReelSpotCss> = {}): PhotoReelSpotCss => ({ kind: "img", x: 0, y: 0, w: 1080, h: 810, fit: "cover", position: "50% 50%", filter: "none", ...overrides });

describe("photo designs as Reels", () => {
  test("only photo designs with a main photo can take a video", () => {
    expect(photoReelDesign("tmpl_single_image")).toBe("single-image");
    expect(photoReelDesign("tmpl_cahaya_berita")).toBe("cahaya");
    // Ranking List has a still per row, builder designs have their own reels.
    expect(photoReelDesign("tmpl_ranking_list_images")).toBeNull();
    expect(photoReelDesign("tmpl_layers")).toBeNull();
    expect(photoReelDesign("tmpl_classic_white_reels")).toBeNull();
    expect(photoReelDesign(undefined)).toBeNull();
    expect(isPhotoReel("photo-reel")).toBe(true);
    expect(isPhotoReel(PHOTO_REEL_TEMPLATE_ID)).toBe(true);
    expect(isPhotoReel("layers-reel")).toBe(false);
    // The render-only rows stay out of every template list.
    expect(RENDER_ONLY_TEMPLATE_IDS).toEqual(["tmpl_layers", "tmpl_layers_reel", "tmpl_photo_reel"]);
    expect(templateRegistry.get(PHOTO_REEL_TEMPLATE_ID)?.type).toBe("video");
  });

  test("the page copy from a photo design, and its checks", () => {
    const config = page();
    expect(config).toEqual({ layoutStyle: "photo-reel", photoTemplateId: "tmpl_single_image", photoTemplateName: "Berita", photoOutputId: "out_1", photoSlideType: "cover", photoContent: { title: "Judul", image: "ast_photo" }, photoStyle: { accent: "#F1FF32" } });
    expect(validatePhotoReel(config)).toBeNull();
    // An odd page type falls back to the cover; a missing page copy is empty, not an error.
    expect(page({ slideType: "<b>" }).photoSlideType).toBe("cover");
    expect(validatePhotoReel({ photoTemplateId: "tmpl_quote_card" })).toBeNull();
    expect(validatePhotoReel({})).toBe("Pilih template foto untuk video ini.");
    expect(validatePhotoReel({ ...config, photoTemplateId: "tmpl_ranking_list_images" })).toBe("Pilih template foto untuk video ini.");
    expect(validatePhotoReel({ ...config, photoSlideType: "cover page" })).toBe("Halaman desain foto tidak valid.");
    expect(validatePhotoReel({ ...config, photoContent: [] })).toBe("Isi desain foto tidak valid.");
    expect(validatePhotoReel({ ...config, photoStyle: "red" })).toBe("Isi desain foto tidak valid.");
    expect(validatePhotoReel({ ...config, photoContent: { title: "x".repeat(70_000) } })).toBe("Isi desain foto terlalu besar.");
    expect(validatePhotoReel({ ...config, photoOutputId: 5 })).toBe("Desain foto asal tidak valid.");
    // Every key of the copy is one the editor keeps on its saves.
    for (const key of Object.keys(config).filter((key) => key !== "layoutStyle")) expect(PHOTO_REEL_KEYS).toContain(key as any);
  });

  test("the frame is always the photo template's own", () => {
    expect(photoReelCanvas(undefined)).toEqual({ width: 1080, height: 1350 });
    expect(resolvePhotoReel({ ...page(), width: 1080, height: 1920, aspectRatio: "9:16" }, { width: 1080, height: 1350 })).toMatchObject({ layoutStyle: "photo-reel", width: 1080, height: 1350, aspectRatio: "4:5" });
    expect(resolvePhotoReel(page(), { width: 1080, height: 1440 })).toMatchObject({ width: 1080, height: 1440, aspectRatio: "3:4" });
    expect(resolvePhotoReel(page(), { width: 1081, height: 1081 })).toMatchObject({ width: 1082, height: 1082, aspectRatio: "1:1" });
  });

  test("the slide input is the photo renderer's, with the stand-in as the main photo", () => {
    const resolved = (reference: unknown) => (reference === "ast_second" ? "http://render/second.jpg" : undefined);
    const input = photoReelSlideInput(page({ content: { title: "Judul", image: "ast_photo", secondaryImage: "ast_second", tertiaryImage: "ast_gone" } }), {
      primary: "data:image/png;base64,AAAA", image: resolved, logoUrl: "logo.png", logoAltUrl: "logo-2.png", footerUrl: "footer.png",
    });
    expect(input.design).toBe("single-image");
    expect(input.images).toEqual({ primary: "data:image/png;base64,AAAA", secondary: "http://render/second.jpg", tertiary: undefined, quaternary: undefined });
    expect([input.logoUrl, input.logoAltUrl, input.footerUrl, input.slideNumber, input.slideCount]).toEqual(["logo.png", "logo-2.png", "footer.png", 1, 1]);
    expect(input.style).toEqual({ accent: "#F1FF32" });
    // Designs without a double logo get none (as the photo renderer passes it).
    expect(photoReelSlideInput(page({ templateId: "tmpl_news_poster_images" }), { image: resolved, logoAltUrl: "logo-2.png" }).logoAltUrl).toBe("");
    // Cahaya pages get their number from the one-page carousel.
    expect(photoReelSlideInput(page({ templateId: "tmpl_cahaya_berita" }), { image: resolved })).toMatchObject({ design: "cahaya", itemCount: 0 });
    expect(() => photoReelSlideInput({}, { image: resolved })).toThrow("Pilih template foto untuk video ini.");
    expect(photoReelCustomFooter({ footerType: "custom", customFooterUrl: "/api/storage/branding/ws/footer.png" })).toBe("branding/ws/footer.png");
    expect(photoReelCustomFooter({ footerType: "custom", customFooterUrl: "https://example.com/footer.png" })).toBeNull();
    expect(photoReelCustomFooter({ footerType: "official-socials" })).toBeNull();
  });

  test("the matte: the page over the video, the photo cut out with its shading kept", () => {
    // Four pixels: page only, photo only, a 50% black gradient over the photo, a grey tint at 50%.
    const black = new Uint8Array([200, 100, 50, 0, 0, 0, 0, 0, 0, 64, 64, 64]);
    const white = new Uint8Array([200, 100, 50, 255, 255, 255, 128, 128, 128, 191, 191, 191]);
    const { rgba, photo } = photoReelMatte(black, white, 4);
    expect([...rgba.subarray(0, 4)]).toEqual([200, 100, 50, 255]);
    expect(rgba[7]).toBe(0);
    expect([...rgba.subarray(8, 12)]).toEqual([0, 0, 0, 127]);
    expect([...rgba.subarray(12, 16)]).toEqual([128, 128, 128, 128]);
    expect(photo).toBe(3);
    // Composited over any video value v, the overlay gives back what the browser drew.
    for (const v of [0, 90, 255]) {
      const [r, , , a] = rgba.subarray(12, 16);
      expect(Math.round((r * a + v * (255 - a)) / 255)).toBeCloseTo(64 + (v * 127) / 255, -0.5);
    }
    expect(() => photoReelMatte(new Uint8Array(3), new Uint8Array(6), 2)).toThrow("Tangkapan desain foto tidak lengkap.");
  });

  test("the video is placed like the photo: fit, crop position, box and frame", () => {
    const frame = { width: 1080, height: 1350 }, video = { width: 1920, height: 1080 };
    // Cover, centred: 1440 × 810, the middle 1080 shown.
    expect(photoReelPlacement(spot(), video, frame)).toEqual({ scaleW: 1440, scaleH: 810, cropX: 180, cropY: 0, cropW: 1080, cropH: 810, x: 0, y: 0, blur: 0, gray: 0 });
    // The photo's crop at the left edge, and in pixels.
    expect(photoReelPlacement(spot({ position: "0% 50%" }), video, frame)).toMatchObject({ cropX: 0, cropW: 1080 });
    expect(photoReelPlacement(spot({ position: "-100px 0px" }), video, frame)).toMatchObject({ cropX: 100, cropW: 1080, x: 0 });
    // Contain: the whole video, letterboxed inside its box.
    expect(photoReelPlacement(spot({ x: 90, y: 400, w: 900, h: 900, fit: "contain" }), video, frame)).toEqual({ scaleW: 900, scaleH: 506, cropX: 0, cropY: 0, cropW: 900, cropH: 506, x: 90, y: 597, blur: 0, gray: 0 });
    // Fill stretches; a background "100% 100%" too.
    expect(photoReelPlacement(spot({ kind: "bg", fit: "100% 100%", w: 600, h: 600 }), video, frame)).toMatchObject({ scaleW: 600, scaleH: 600 });
    // A box past the frame is clipped to it; one wholly outside shows nothing.
    expect(photoReelPlacement(spot({ x: -60, y: 1000, w: 1200, h: 675 }), video, frame)).toMatchObject({ x: 0, y: 1000, cropX: 60, cropY: 0, cropW: 1080, cropH: 350 });
    expect(photoReelPlacement(spot({ y: 1400 }), video, frame)).toBeNull();
    expect(photoReelPlacement(spot({ w: 0 }), video, frame)).toBeNull();
    // A blurred, greyed backdrop keeps its blur and grey (the matte holds the linear filters).
    expect(photoReelPlacement(spot({ filter: "blur(24px) grayscale(1) brightness(0.6)" }), video, frame)).toMatchObject({ blur: 24, gray: 1 });
    expect(photoReelPlacement(spot({ filter: "grayscale(40%)" }), video, frame)).toMatchObject({ blur: 0, gray: 0.4 });
  });

  test("the encode's graph puts the video in every spot, then the page on top", () => {
    const one = photoReelPlacement(spot(), { width: 1920, height: 1080 }, { width: 1080, height: 1350 })!;
    expect(photoReelFilter([one])).toBe("[0:v]scale=1440:810:flags=bicubic,setsar=1,format=rgba,crop=1080:810:180:0[v0];[1:v]format=rgba[m0];[m0][v0]overlay=0:0:format=auto[m1];[m1][2:v]overlay=0:0:format=auto,format=yuv420p[out]");
    const backdrop = { ...one, cropH: 1350, scaleH: 1350, scaleW: 2400, cropX: 660, blur: 40, gray: 0 };
    const graph = photoReelFilter([backdrop, one]);
    expect(graph.startsWith("[0:v]split=2[s0][s1];[s0]scale=2400:1350")).toBe(true);
    // A blur is drawn at a quarter of the size.
    expect(graph).toContain("crop=1080:1350:660:0,scale=270:338,gblur=sigma=10,scale=1080:1350,format=rgba[v0]");
    expect(graph).toContain("[m0][v0]overlay=0:0:format=auto[m1];[m1][v1]overlay=0:0:format=auto[m2];[m2][2:v]overlay");
    expect(() => photoReelFilter([])).toThrow("Desain foto ini tidak punya tempat foto untuk video.");
  });

  test("the stand-in photo has the video's shape, at most 1920 px", () => {
    expect(photoReelStandInSize({ width: 3840, height: 2160 })).toEqual({ width: 1920, height: 1080 });
    expect(photoReelStandInSize({ width: 721, height: 1281 })).toEqual({ width: 722, height: 1282 });
    expect(photoReelStandInSize(null)).toEqual({ width: 1920, height: 1080 });
  });
});
