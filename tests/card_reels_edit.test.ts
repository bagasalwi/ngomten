import { describe, expect, test } from "bun:test";
import {
  MEDIA_SCALE_RANGE, MUSIC_SIZES, REELS_CARD_SIZES, cardReelsDragValue, cardReelsLogoLeft, cardReelsMediaBox, cardReelsPartForGroup,
  cardReelsSizeSpec, cardReelsStepValue, onCanvas, reelsCardPartForGroup,
} from "../apps/web/src/lib/card-reels-edit";
import { MUSIC_LYRICS_FIELDS, REELS_CARD_FIELDS, resolveMusicLyrics, resolveReelsCard, validateMusicLyrics, validateReelsCard, renderReelsCardHtml } from "../packages/template-engine/src";

const range = (fields: Array<{ key: string; min?: number; max?: number }>, key: string) => { const f = fields.find((x) => x.key === key)!; return [f.min, f.max]; };

describe("card reels sizes map to existing, validated keys", () => {
  test("ranges come from the template fields and validation", () => {
    expect([REELS_CARD_SIZES.card.key, REELS_CARD_SIZES.logo.key, REELS_CARD_SIZES.media.key]).toEqual(["cardWidth", "logoWidth", "mediaScale"]);
    expect([REELS_CARD_SIZES.card.min, REELS_CARD_SIZES.card.max]).toEqual(range(REELS_CARD_FIELDS, "cardWidth"));
    expect([REELS_CARD_SIZES.logo.min, REELS_CARD_SIZES.logo.max]).toEqual(range(REELS_CARD_FIELDS, "logoWidth"));
    expect([MUSIC_SIZES.card.min, MUSIC_SIZES.card.max]).toEqual(range(MUSIC_LYRICS_FIELDS, "cardWidth"));
    expect([MUSIC_SIZES.logo.min, MUSIC_SIZES.logo.max]).toEqual(range(MUSIC_LYRICS_FIELDS, "logoWidth"));
    expect(MUSIC_SIZES.lyrics.key).toBe("lyricsFontSize");
    expect([MUSIC_SIZES.lyrics.min, MUSIC_SIZES.lyrics.max]).toEqual(range(MUSIC_LYRICS_FIELDS, "lyricsFontSize"));
  });

  test("the video scale range is exactly what both validators accept", () => {
    const reels = (mediaScale: number) => validateReelsCard(resolveReelsCard({ mediaScale }));
    const music = (mediaScale: number) => validateMusicLyrics(resolveMusicLyrics({ mediaScale }));
    for (const check of [reels, music]) {
      expect(check(MEDIA_SCALE_RANGE.min)).toBeNull();
      expect(check(MEDIA_SCALE_RANGE.max)).toBeNull();
      expect(check(MEDIA_SCALE_RANGE.min - 0.01)).not.toBeNull();
      expect(check(MEDIA_SCALE_RANGE.max + 0.01)).not.toBeNull();
    }
  });

  test("every value in a range validates (card at its widest and narrowest, logo, lyrics)", () => {
    for (const [cardX, cardAlign] of [[0, "center"], [-200, "center"], [120, "left"], [-90, "right"]] as const) {
      const c = resolveReelsCard({ cardX, cardAlign, cardPadding: 60 });
      const spec = cardReelsSizeSpec(REELS_CARD_SIZES, c, "card");
      expect(spec.min).toBe(300);
      for (const cardWidth of [spec.min, spec.max]) expect(validateReelsCard({ ...c, cardWidth })).toBeNull();
      expect(validateReelsCard({ ...c, cardWidth: spec.max + 1 })).not.toBeNull();
    }
    // Validation wants padding·2 + 100 px of text; the widest padding (100) still fits the 300 px minimum.
    expect(cardReelsSizeSpec(REELS_CARD_SIZES, resolveReelsCard({ cardPadding: 100 }), "card").min).toBe(300);
    const m = resolveMusicLyrics({ cardPadding: 100, cardX: 0 });
    expect(validateMusicLyrics({ ...m, cardWidth: cardReelsSizeSpec(MUSIC_SIZES, m, "card").min })).toBeNull();
    for (const lyricsFontSize of [MUSIC_SIZES.lyrics.min, MUSIC_SIZES.lyrics.max]) expect(validateMusicLyrics(resolveMusicLyrics({ lyricsFontSize }))).toBeNull();
  });

  test("the logo stays on the canvas: sideways room and the bottom edge cap its width", () => {
    const centred = resolveReelsCard({ logoX: 300 });
    // Centred and moved 300 px right: 1080 − 2·300 = 480 px of room.
    expect(cardReelsSizeSpec(REELS_CARD_SIZES, centred, "logo").max).toBe(480);
    expect(cardReelsLogoLeft(centred, 480) + 480).toBe(1080);
    // Logo row 0.25 tall per width, 1800 px down: (1920 − 1800) / 0.25 = 480, under the 600 cap.
    expect(cardReelsSizeSpec(REELS_CARD_SIZES, resolveReelsCard({ logoTop: 1800 }), "logo", 0.25).max).toBe(480);
    // logoScale draws the logo larger: the width key is capped accordingly.
    expect(cardReelsSizeSpec(REELS_CARD_SIZES, resolveReelsCard({ logoScale: 2 }), "logo").max).toBe(540);
    expect(cardReelsSizeSpec(REELS_CARD_SIZES, resolveReelsCard({}), "logo").max).toBe(600);
    expect(cardReelsLogoLeft(resolveReelsCard({ logoPosition: "left", logoX: 10 }), 220)).toBe(38);
    expect(cardReelsLogoLeft(resolveReelsCard({ logoPosition: "right", logoX: -10 }), 220)).toBe(822);
  });
});

describe("steps and pointer values", () => {
  test("−/+ moves one step, snapped to the step grid, and stops at the ends", () => {
    const card = REELS_CARD_SIZES.card;
    expect(cardReelsStepValue(card, 1024, 1)).toBe(1030);
    expect(cardReelsStepValue(card, 1024, -1)).toBe(1010);
    expect(cardReelsStepValue(card, 1080, 1)).toBeNull();
    expect(cardReelsStepValue(card, 300, -1)).toBeNull();
    expect(cardReelsStepValue({ ...card, max: 1047 }, 1040, 1)).toBe(1047);
    expect(cardReelsStepValue({ ...card, max: 1047 }, 1047, 1)).toBeNull();
    expect(cardReelsStepValue(REELS_CARD_SIZES.media, 1, 1)).toBe(1.05);
    expect(cardReelsStepValue(REELS_CARD_SIZES.media, 0.35, -1)).toBeNull();
    expect(cardReelsStepValue(MUSIC_SIZES.lyrics, 64, -1)).toBe(62);
  });
  test("pointer resizes land on whole pixels (1% for the video) inside the range", () => {
    expect(cardReelsDragValue(REELS_CARD_SIZES.card, 873.6)).toBe(874);
    expect(cardReelsDragValue(REELS_CARD_SIZES.card, 5000)).toBe(1080);
    expect(cardReelsDragValue(REELS_CARD_SIZES.media, 0.734)).toBe(0.73);
    expect(cardReelsDragValue(REELS_CARD_SIZES.media, 0.1)).toBe(0.35);
  });
});

describe("video box", () => {
  test("matches the ffmpeg graph: fit (contain, blur) or fill (cover) a scaled canvas box, centred, then offset", () => {
    // 16:9 clip, cover at 0.6: the 648 × 1152 box is filled by height → 2048 × 1152, not cropped.
    expect(cardReelsMediaBox({ mediaFit: "cover", mediaScale: 0.6 }, 16 / 9)).toEqual({ left: (1080 - 2048) / 2, top: 384, width: 2048, height: 1152 });
    // Same clip contained: fits the width → 648 × 364.5.
    const contain = cardReelsMediaBox({ mediaFit: "blur-backdrop", mediaScale: 0.6, mediaOffsetX: 10, mediaOffsetY: -260 }, 16 / 9);
    expect(contain).toEqual({ left: 216 + 10, top: (1920 - 364.5) / 2 - 260, width: 648, height: 364.5 });
    // A 9:16 clip at scale 1 fills the canvas either way.
    expect(cardReelsMediaBox({ mediaFit: "cover", mediaScale: 1 }, 9 / 16)).toEqual({ left: 0, top: 0, width: 1080, height: 1920 });
    expect(onCanvas({ left: -484, top: 384, width: 2048, height: 1152 })).toEqual({ left: 0, top: 384, width: 1080, height: 1152 });
    expect(onCanvas({ left: 1100, top: 0, width: 10, height: 10 })).toBeNull();
  });
});

test("inspector groups select the element they size", () => {
  expect(["Kartu", "Badge", "Judul", "Subjudul", "Kredit", "Footer", "Logo", "Media"].map(reelsCardPartForGroup)).toEqual(["card", "card", "card", "card", "card", "card", "logo", "media"]);
  expect(["Kartu lagu", "Judul lagu", "Artis & album", "Lirik", "Logo", "Media", "Bingkai video"].map(cardReelsPartForGroup)).toEqual(["card", "card", "card", "lyrics", "logo", "media", "media"]);
});

test("a resized card renders with the new width where the helper puts it", () => {
  const html = renderReelsCardHtml(resolveReelsCard({ headline: "Judul", cardWidth: 874, cardX: -40 }));
  // No place stored: the card starts above the strip the apps cover (420 px, since 064eda1).
  expect(html).toContain("left:63px;bottom:420px;width:874px");
});
