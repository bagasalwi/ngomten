import { describe, expect, test } from "bun:test";
import { REELS_CARD_ID, REELS_CARD_SLUG, REELS_CARD_DEFAULTS, templateRegistry, getBuiltInTemplateDefaults, resolveTemplateConfig, pickTemplateDefaultConfig, validateTemplateDefaultConfig, validateReelsCard, reelsCardShown, renderReelsCardHtml, reelsCardVideoFilter } from "../packages/template-engine/src";

describe("Reels Card configuration", () => {
  test("registers a distinct fixed portrait video and isolates saved defaults", () => {
    expect(templateRegistry.get(REELS_CARD_ID)).toEqual(templateRegistry.get(REELS_CARD_SLUG));
    expect(templateRegistry.get(REELS_CARD_ID)?.dimensions).toEqual({ width: 1080, height: 1920 });
    const config = resolveTemplateConfig(REELS_CARD_ID, { cardDurationSeconds: 7, cardBg: "#123456" }, { cardDurationSeconds: 3 });
    expect(config.cardDurationSeconds).toBe(3);
    expect(config.cardBg).toBe("#123456");
    expect(getBuiltInTemplateDefaults("mokultur-white").mediaScale).toBe(1.5);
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
