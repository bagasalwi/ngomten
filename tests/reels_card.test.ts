import { describe, expect, test } from "bun:test";
import { reelsCardFfmpegArgs } from "../apps/video-renderer/src/reels-card";
import { REELS_CAPTION_ZONE, REELS_CARD_ID, REELS_CARD_SLUG, REELS_CARD_DEFAULTS, REELS_CARD_ASSETS, resolveReelsCard, reelsCardRange, reelsCardOutputDuration, reelsLogoShown, reelsLogoTimed, templateRegistry, getBuiltInTemplateDefaults, resolveTemplateConfig, pickTemplateDefaultConfig, validateTemplateDefaultConfig, validateReelsCard, validateReelsInsert, newReelsInsert, reelsInserts, reelsInsertShown, reelsInsertEnd, reelsCardShown, renderReelsCardHtml, reelsCardVideoFilter } from "../packages/template-engine/src";

describe("Reels Card configuration", () => {
  test("registers a distinct fixed portrait video and isolates saved defaults", () => {
    expect(templateRegistry.get(REELS_CARD_ID)).toEqual(templateRegistry.get(REELS_CARD_SLUG));
    expect(templateRegistry.get(REELS_CARD_ID)?.dimensions).toEqual({ width: 1080, height: 1920 });
    const config = resolveTemplateConfig(REELS_CARD_ID, { cardDurationSeconds: 7, cardBg: "#123456" }, { cardDurationSeconds: 3 });
    expect(config.cardDurationSeconds).toBe(3);
    expect(config.cardBg).toBe("#123456");
    expect(getBuiltInTemplateDefaults("classic-white").mediaScale).toBe(1.5);
    expect(getBuiltInTemplateDefaults(REELS_CARD_ID).mediaScale).toBe(1);
    expect(pickTemplateDefaultConfig({ cardStartSeconds: 2, cardDurationSeconds: null, cardRadius: 20, headline: "private", source: "credit", mediaAssetId: "asset", mediaOffsetX: 10, mediaDuration: 10 }))
      .toEqual({ cardStartSeconds: 2, cardDurationSeconds: null, cardRadius: 20 });
  });

  test("rejects malformed timing, unsafe assets, invalid styles, and off-canvas geometry", () => {
    for (const config of [
      { cardStartSeconds: -1 }, { cardStartSeconds: NaN }, { cardStartSeconds: "0" },
      { cardDurationSeconds: 0 }, { cardDurationSeconds: -2 }, { cardDurationSeconds: Infinity },
      { cardDurationSeconds: "5" }, { cardVisible: 1 }, { headlineFont: "url(evil)" },
      { cardWidth: 1081 }, { cardX: 100 }, { cardBg: "red" }, { width: 720 },
      { customLogoUrl: "http://127.0.0.1/private" }, { customFooterUrl: "/api/storage/branding/../private.png" },
    ]) expect(validateReelsCard(config)).not.toBeNull();
    expect(validateReelsCard({ customLogoUrl: "/api/storage/branding/logo_123.png", cardDurationSeconds: null })).toBeNull();
    expect(validateTemplateDefaultConfig({ ...REELS_CARD_DEFAULTS, cardDurationSeconds: -1 })).not.toBeNull();
    expect(validateReelsCard({ cardStartSeconds: 10 }, 10)).toContain("akhir video");
    expect(validateReelsCard({ cardStartSeconds: 10, cardVisible: false }, 2)).toBeNull();
  });
});

describe("where a new card stands", () => {
  test("just above the strip the apps cover with the caption and the buttons", () => {
    expect(REELS_CARD_DEFAULTS).toMatchObject({ cardBottom: REELS_CAPTION_ZONE });
    expect(resolveTemplateConfig(REELS_CARD_ID).cardBottom).toBe(420);
    expect(renderReelsCardHtml({}, "card")).toContain("bottom:420px");
  });

  test("a card made before keeps the place it was saved with", () => {
    const saved = { cardBottom: 245 };
    expect(resolveReelsCard(saved).cardBottom).toBe(245);
    expect(resolveTemplateConfig(REELS_CARD_ID, undefined, saved).cardBottom).toBe(245);
    expect(renderReelsCardHtml(saved, "card")).toContain("bottom:245px");
  });
});

test("card timing is output-relative and uses an exclusive end boundary", () => {
  expect(reelsCardShown({}, 0, 10)).toBe(true);
  expect(reelsCardShown({}, 149 / 30, 10)).toBe(true);
  expect(reelsCardShown({}, 150 / 30, 10)).toBe(false);
  expect(reelsCardShown({}, 299 / 30, 10)).toBe(false);
  expect(reelsCardShown({}, 1.99, 2)).toBe(true);
  expect(reelsCardShown({}, 2, 2)).toBe(false);
  const custom = { cardStartSeconds: 2, cardDurationSeconds: 5 };
  expect([1.9, 2, 6.99, 7, 2].map(time => reelsCardShown(custom, time, 10))).toEqual([false, true, true, false, true]);
  expect(reelsCardShown({ cardDurationSeconds: null }, 9.9, 10)).toBe(true);
  expect(reelsCardShown({ cardVisible: false }, 0, 10)).toBe(false);
});

test("layer HTML preserves safe bold copy and separates persistent branding", () => {
  const config = { headline: 'Hello **world** <script>alert(1)</script>', source: 'A & B' };
  const card = renderReelsCardHtml(config, "card");
  expect(card).toContain('<strong style="font-weight:700">world</strong>');
  expect(card).toContain('&lt;script&gt;');
  expect(card).toContain('A &amp; B');
  expect(card).not.toContain('id="reels-logo"');
  expect(renderReelsCardHtml(config, "logo")).not.toContain('id="reels-card"');
  expect(renderReelsCardHtml({ ...config, showSource: false })).not.toContain('A &amp; B');
  const filter = reelsCardVideoFilter({}, 10);
  expect(filter).toContain("gte(t,0)*lt(t,5)");
  expect(filter).toContain("[media][1:v]overlay");
  expect(reelsCardVideoFilter({ cardDurationSeconds: null, mediaFit: 'contain' }, 10)).toContain('lt(t,10)');
  expect(reelsCardVideoFilter({ cardVisible: false }, 10)).toContain("enable='0'");
});

describe("Sisipan gambar (timed image inserts)", () => {
  const insert = { id: "ins_a", assetId: "ast_1", start: 2, duration: 3, x: 180, y: 520, width: 720, height: null, radius: 32, shadow: true, fade: true };
  test("validation: shape, ranges, on canvas, before the end, unique ids, at most ten", () => {
    expect(validateReelsCard({ inserts: [insert] })).toBeNull();
    expect(validateReelsCard({ inserts: [insert] }, 10)).toBeNull();
    expect(validateReelsCard({ inserts: [insert] }, 2)).toContain("sebelum akhir video");
    expect(validateReelsCard({ inserts: "x" })).toBe("Sisipan gambar tidak valid.");
    expect(validateReelsCard({ inserts: Array.from({ length: 11 }, (_, i) => ({ ...insert, id: `i${i}` })) })).toContain("Maksimal 10");
    expect(validateReelsCard({ inserts: [insert, { ...insert }] })).toContain("id ganda");
    for (const bad of [
      { id: "bad id" }, { assetId: "../x" }, { start: -1 }, { start: 181 }, { duration: 0 }, { duration: "3" }, { width: 50 }, { width: 1200 },
      { height: 10 }, { x: 1050 }, { y: 1900 }, { x: -700 }, { radius: 300 }, { shadow: "yes" }, { fade: 1 },
    ]) expect(validateReelsCard({ inserts: [{ ...insert, ...bad }] })).not.toBeNull();
    expect(validateReelsCard({ inserts: [{ ...insert, duration: null, height: 400, x: -200 }] })).toBeNull();
    expect(validateReelsInsert(null, 2)).toBe("Sisipan gambar 3: tidak valid.");
    expect(newReelsInsert("ast_9", 4.26)).toMatchObject({ assetId: "ast_9", start: 4.3, duration: 3, width: 720, fade: true });
    expect(reelsInserts({})).toEqual([]);
  });

  test("shown between its seconds (exclusive end), or until the video ends", () => {
    expect([1.9, 2, 4.99, 5, 9].map((t) => reelsInsertShown(insert, t, 10))).toEqual([false, true, true, false, false]);
    expect([0, 9.9, 10].map((t) => reelsInsertShown({ start: 0, duration: null }, t, 10))).toEqual([true, true, false]);
    expect(reelsInsertEnd({ start: 8, duration: 5 }, 10)).toBe(10);
  });

  test("HTML: the inserts sit between the logo and the card; one layer alone; a missing image is said", () => {
    const config = { headline: "x", inserts: [insert, { ...insert, id: "ins_b", assetId: "ast_2", height: 400, fade: false }] };
    const all = renderReelsCardHtml(config, "all", { ...REELS_CARD_ASSETS, insertImages: { ast_1: "/api/storage/a.png" } }, { hitTargets: true });
    expect(all.indexOf('id="reels-logo"')).toBeLessThan(all.indexOf('id="reels-insert-ins_a"'));
    expect(all.indexOf('id="reels-insert-ins_a"')).toBeLessThan(all.indexOf('id="reels-card"'));
    expect(all).toContain('data-insert="ins_a" data-preview-task="sisipan"');
    expect(all).toContain('left:180px;top:520px;width:720px;border-radius:32px');
    expect(all).toContain('src="/api/storage/a.png"');
    expect(all).toContain("height:400px;");
    expect(all).toContain("Gambar tidak ditemukan");
    const one = renderReelsCardHtml(config, "insert:ins_b");
    expect(one).toContain('id="reels-insert-ins_b"');
    expect(one).not.toContain('id="reels-insert-ins_a"');
    expect(one).not.toContain('id="reels-card"');
    expect(one).not.toContain('id="reels-logo"');
    expect(renderReelsCardHtml(config, "card")).not.toContain("reels-insert");
    expect(renderReelsCardHtml(config, "logo")).not.toContain("reels-insert");
  });

  test("filter graph: inputs 3… overlaid between the logo and the card, with fades and enable windows", () => {
    const filter = reelsCardVideoFilter({ inserts: [insert, { ...insert, id: "ins_b", start: 6, duration: null, fade: false }] }, 10);
    expect(filter).toContain("[3:v]format=rgba,fade=t=in:st=2:d=0.35:alpha=1,fade=t=out:st=4.65:d=0.35:alpha=1[insimg0]");
    expect(filter).toContain("[branded][insimg0]overlay=0:0:eof_action=repeat:enable='gte(t,2)*lt(t,5)'[ins0]");
    expect(filter).toContain("[4:v]format=rgba[insimg1];[ins0][insimg1]overlay=0:0:eof_action=repeat:enable='gte(t,6)*lt(t,10)'[ins1]");
    expect(filter).toContain("[ins1][2:v]overlay=0:0:eof_action=repeat:enable='gte(t,0)*lt(t,5)'[out]");
    expect(reelsCardVideoFilter({}, 10)).toContain("[branded][2:v]overlay");
  });
});

describe("Potong video (trim)", () => {
  test("range: the kept part of the video, never shorter than half a second or past the video", () => {
    expect(reelsCardRange({}, 10)).toEqual({ start: 0, end: 10, duration: 10 });
    expect(reelsCardRange({ mediaTrimStart: 2, mediaTrimEnd: 7 }, 10)).toEqual({ start: 2, end: 7, duration: 5 });
    expect(reelsCardRange({ mediaTrimStart: 2, mediaTrimEnd: 12 }, 10)).toEqual({ start: 2, end: 10, duration: 8 });
    expect(reelsCardRange({ mediaTrimStart: 9.8 }, 10)).toEqual({ start: 9.5, end: 10, duration: 0.5 });
    expect(reelsCardOutputDuration({ mediaTrimStart: 1.5, mediaTrimEnd: null }, 10)).toBe(8.5);
  });

  test("validation: trims in range, the card and the inserts inside the kept part", () => {
    expect(validateReelsCard({ mediaTrimStart: 2, mediaTrimEnd: 7 }, 10)).toBeNull();
    expect(validateReelsCard({ mediaTrimStart: -1 })).toContain("Potong video");
    expect(validateReelsCard({ mediaTrimEnd: 2, mediaTrimStart: 1.8 })).toContain("Potong video");
    expect(validateReelsCard({ mediaTrimEnd: "7" })).toContain("Potong video");
    expect(validateReelsCard({ mediaTrimStart: 9.8 }, 10)).toContain("terlalu dekat");
    // The card may start before the kept part (it shows from the first frame), not after its end.
    expect(validateReelsCard({ mediaTrimStart: 2, mediaTrimEnd: 7, cardStartSeconds: 0 }, 10)).toBeNull();
    expect(validateReelsCard({ mediaTrimStart: 2, mediaTrimEnd: 7, cardStartSeconds: 7 }, 10)).toContain("akhir video");
    expect(validateReelsCard({ mediaTrimEnd: 7, inserts: [{ id: "a", assetId: "x", start: 8, duration: 1, x: 0, y: 0, width: 400, height: null, radius: 0, shadow: false, fade: false }] }, 10)).toContain("sebelum akhir video");
  });

  test("filter and ffmpeg args: windows shift by the trimmed start, the input seeks to it", () => {
    // Video 10 s trimmed to 2–7 (output 5 s): card at video second 4 for 2 s → output 2–4; an insert from 1 s shows from the start for its remaining second.
    const config = { mediaTrimStart: 2, mediaTrimEnd: 7, cardStartSeconds: 4, cardDurationSeconds: 2, inserts: [{ id: "a", assetId: "x", start: 1, duration: 2, x: 0, y: 0, width: 400, height: null, radius: 0, shadow: false, fade: false }] };
    const filter = reelsCardVideoFilter(config, 5);
    expect(filter).toContain("[2:v]overlay=0:0:eof_action=repeat:enable='gte(t,2)*lt(t,4)'[out]");
    expect(filter).toContain("enable='gte(t,0)*lt(t,1)'[ins0]");
    // "Sampai akhir" ends with the kept part.
    expect(reelsCardVideoFilter({ mediaTrimStart: 2, cardStartSeconds: 3, cardDurationSeconds: null }, 8)).toContain("gte(t,1)*lt(t,8)");
    // A card that ends before the kept part never shows.
    expect(reelsCardVideoFilter({ mediaTrimStart: 5, cardStartSeconds: 0, cardDurationSeconds: 2 }, 5)).toContain("enable='0'");
    const args = reelsCardFfmpegArgs("in.mp4", true, "logo.png", "card.png", "out.mp4", config, 5, 23, "veryfast");
    const seek = args.indexOf("-ss");
    expect(seek).toBeGreaterThan(-1);
    expect(args[seek + 1]).toBe("2");
    expect(seek).toBeLessThan(args.indexOf("-i"));
    expect(args[args.indexOf("-t") + 1]).toBe("5");
    expect(reelsCardFfmpegArgs("in.png", false, "logo.png", "card.png", "out.mp4", config, 5, 23, "veryfast")).not.toContain("-ss");
    expect(reelsCardFfmpegArgs("in.mp4", true, "logo.png", "card.png", "out.mp4", {}, 10, 23, "veryfast")).not.toContain("-ss");
  });
});

describe("Waktu logo", () => {
  test("validation and the window: the whole reel by default, else its seconds", () => {
    expect(validateReelsCard({ logoStartSeconds: 2, logoDurationSeconds: 3, logoFade: true })).toBeNull();
    for (const bad of [{ logoStartSeconds: -1 }, { logoStartSeconds: "2" }, { logoDurationSeconds: 0 }, { logoDurationSeconds: 200 }, { logoFade: "yes" }]) expect(validateReelsCard(bad)).not.toBeNull();
    expect(validateReelsCard({ logoStartSeconds: 10 }, 10)).toContain("Mulai logo");
    expect(validateReelsCard({ logoStartSeconds: 10, logoType: "none" }, 10)).toBeNull();
    expect([0, 5, 9.9].map((t) => reelsLogoShown({}, t, 10))).toEqual([true, true, true]);
    expect([1.9, 2, 4.99, 5].map((t) => reelsLogoShown({ logoStartSeconds: 2, logoDurationSeconds: 3 }, t, 10))).toEqual([false, true, true, false]);
    expect(reelsLogoShown({ logoType: "none" }, 0, 10)).toBe(false);
    expect([reelsLogoTimed({}), reelsLogoTimed({ logoStartSeconds: 1 }), reelsLogoTimed({ logoDurationSeconds: 3 }), reelsLogoTimed({ logoStartSeconds: 1, logoType: "none" })]).toEqual([false, true, true, false]);
  });

  test("filter: an untimed logo overlays as before; a timed one gets a window, a fading one a looped input", () => {
    expect(reelsCardVideoFilter({}, 10)).toContain("[media][1:v]overlay=0:0:eof_action=repeat[branded]");
    expect(reelsCardVideoFilter({ logoStartSeconds: 2, logoDurationSeconds: 3 }, 10)).toContain("[media][1:v]overlay=0:0:eof_action=repeat:enable='gte(t,2)*lt(t,5)'[branded]");
    expect(reelsCardVideoFilter({ logoDurationSeconds: 4, mediaTrimStart: 1 }, 9)).toContain("enable='gte(t,0)*lt(t,3)'[branded]");
    const fading = reelsCardVideoFilter({ logoStartSeconds: 2, logoDurationSeconds: 3, logoFade: true }, 10);
    expect(fading).toContain("[1:v]format=rgba,fade=t=in:st=2:d=0.35:alpha=1,fade=t=out:st=4.65:d=0.35:alpha=1[logoimg];[media][logoimg]overlay=0:0:eof_action=repeat:enable='gte(t,2)*lt(t,5)'[branded]");
    const args = reelsCardFfmpegArgs("in.mp4", true, "logo.png", "card.png", "out.mp4", { logoStartSeconds: 2, logoDurationSeconds: 3, logoFade: true }, 10, 23, "veryfast");
    // The logo PNG is looped (after the video input, before the logo; resource limits add -threads before each -i).
    expect(args.filter((a) => a === "-loop")).toHaveLength(1);
    expect(args.indexOf("-loop")).toBeGreaterThan(args.indexOf("in.mp4"));
    expect(args.indexOf("-loop")).toBeLessThan(args.indexOf("logo.png"));
    const plain = reelsCardFfmpegArgs("in.mp4", true, "logo.png", "card.png", "out.mp4", { logoStartSeconds: 2, logoDurationSeconds: 3 }, 10, 23, "veryfast");
    expect(plain.filter((a) => a === "-loop")).toHaveLength(0);
  });
});

describe("Sisipan gambar: fokus dan masuk dari bawah", () => {
  const insert = { id: "ins_a", assetId: "ast_1", start: 2, duration: 3, x: 180, y: 520, width: 720, height: 540, radius: 32, shadow: true, fade: true };
  test("focus and slide are optional and checked; the photo is cropped around its focus", () => {
    expect(validateReelsCard({ inserts: [{ ...insert, focusX: 20, focusY: 80, slide: true }] })).toBeNull();
    expect(validateReelsCard({ inserts: [{ ...insert, focusX: 120 }] })).toContain("fokus");
    expect(validateReelsCard({ inserts: [{ ...insert, slide: "yes" }] })).not.toBeNull();
    const html = renderReelsCardHtml({ inserts: [{ ...insert, focusX: 20, focusY: 80 }] }, "inserts", { ...REELS_CARD_ASSETS, insertImages: { ast_1: "/api/storage/a.png" } });
    expect(html).toContain("object-fit:cover;object-position:20% 80%;");
    expect(renderReelsCardHtml({ inserts: [insert] }, "inserts", { ...REELS_CARD_ASSETS, insertImages: { ast_1: "/api/storage/a.png" } })).toContain("object-position:50% 50%;");
    expect(renderReelsCardHtml({ inserts: [{ ...insert, height: null }] }, "inserts", { ...REELS_CARD_ASSETS, insertImages: { ast_1: "/api/storage/a.png" } })).not.toContain("object-position");
  });
  test("filter: a sliding insert rides up over the fade time, from 60 px below", () => {
    const filter = reelsCardVideoFilter({ inserts: [{ ...insert, slide: true }] }, 10);
    expect(filter).toContain("overlay=0:'if(lt(t,2.35),60*(1-(t-2)/0.35),0)':eof_action=repeat:enable='gte(t,2)*lt(t,5)'[ins0]");
    expect(reelsCardVideoFilter({ inserts: [insert] }, 10)).toContain("overlay=0:0:eof_action=repeat:enable='gte(t,2)*lt(t,5)'[ins0]");
    // Trimmed start shifts the slide too.
    expect(reelsCardVideoFilter({ mediaTrimStart: 1, inserts: [{ ...insert, slide: true }] }, 9)).toContain("if(lt(t,1.35),60*(1-(t-1)/0.35),0)");
  });
});
