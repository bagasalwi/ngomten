import { expect, test } from "bun:test";
import { REELS_CAPTION_ZONE } from "../packages/template-engine/src";
import { REELS_SAFE_ZONE, REELS_SAFE_ZONE_PCT, SAFE_ZONES, safeZonePct } from "../apps/web/src/lib/reels-safe-zone";

test("the Instagram guide is the one the Reels Card warning uses", () => {
  expect(SAFE_ZONES.instagram.zone).toEqual(REELS_SAFE_ZONE);
  expect(SAFE_ZONES.instagram.zone.bottom).toBe(REELS_CAPTION_ZONE);
  expect(safeZonePct(SAFE_ZONES.instagram.zone)).toEqual(REELS_SAFE_ZONE_PCT);
});

test("the TikTok guide keeps the tabs, the buttons and the caption clear", () => {
  expect(SAFE_ZONES.tiktok.zone).toEqual({ top: 160, right: 120, bottom: 480, left: 60 });
  expect(safeZonePct(SAFE_ZONES.tiktok.zone)).toEqual({ top: 8.33, right: 11.11, bottom: 25, left: 5.56 });
});

test("each guide names itself and its three covered strips", () => {
  for (const guide of Object.values(SAFE_ZONES)) {
    expect(guide.label.length).toBeGreaterThan(0);
    expect(Object.keys(guide.bands).sort()).toEqual(["bottom", "right", "top"]);
  }
});
