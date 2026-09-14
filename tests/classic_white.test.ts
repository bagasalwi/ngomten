import { expect, test } from "bun:test";
import { CLASSIC_WHITE_VARIANTS, getClassicWhiteVariant, templateRegistry } from "../packages/template-engine/src";

test("Classic White supports image templates and stable legacy defaults", () => {
  expect(new Set(CLASSIC_WHITE_VARIANTS.map((v) => v.id)).size).toBe(4);
  expect(getClassicWhiteVariant("old-value").id).toBe("classic");
  expect(templateRegistry.get("tmpl_mokultur_white_images")?.dimensions).toEqual({ width: 1080, height: 1350 });
  expect(templateRegistry.get("tmpl_mokultur_white_reels")?.type).toBe("video");
});
