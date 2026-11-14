import { describe, expect, test } from "bun:test";
import {
  getBuiltInTemplateDefaults,
  pickTemplateDefaultConfig,
  resolveTemplateConfig,
  validateTemplateDefaultConfig,
} from "../packages/template-engine/src";

describe("template design defaults", () => {
  test("uses the requested Classic White defaults", () => {
    const defaults = getBuiltInTemplateDefaults("tmpl_mokultur_white_reels");
    expect(defaults.headlineLetterSpacing).toBe(-3);
    expect(defaults.mediaScale).toBe(1.5);
  });

  test("uses the requested Split Editorial defaults and card color", () => {
    const defaults = getBuiltInTemplateDefaults("split-editorial");
    expect(defaults.headlineSize).toBe(60);
    expect(defaults.headlineLineHeight).toBe(1.05);
    expect(defaults.mediaFit).toBe("blur-backdrop");
    expect(defaults.mediaScale).toBe(1.4);
    expect(defaults.cardBg).toBe("#0F172A");
    expect(defaults.cardOffsetY).toBe(0);
  });

  test("layers saved defaults and explicit output config", () => {
    const resolved = resolveTemplateConfig("split-editorial", { mediaScale: 1.2, cardBg: "#111111" }, { mediaScale: 1.6 });
    expect(resolved.mediaScale).toBe(1.6);
    expect(resolved.cardBg).toBe("#111111");
    expect(pickTemplateDefaultConfig({ headline: "content", headlineSize: 52 })).toEqual({ headlineSize: 52 });
  });

  test("every reel style can be saved as a default, the Kutipan + Gambar reel too", () => {
    expect(validateTemplateDefaultConfig({ layoutStyle: "mokultur-kutipan-reels" })).toBeNull();
    expect(validateTemplateDefaultConfig(resolveTemplateConfig("mokultur-kutipan-reels"))).toBeNull();
    expect(validateTemplateDefaultConfig({ layoutStyle: "no-such-style" })).toContain("layoutStyle");
  });

  test("rejects unsafe default values", () => {
    expect(validateTemplateDefaultConfig({ cardBg: "red" })).toContain("cardBg");
    expect(validateTemplateDefaultConfig({ mediaFit: "stretch" })).toContain("mediaFit");
    expect(validateTemplateDefaultConfig({ headlineSize: 200 })).toContain("headlineSize");
    expect(validateTemplateDefaultConfig({ mediaScale: 0.1 })).toContain("mediaScale");
    expect(validateTemplateDefaultConfig({ cardOffsetY: 300 })).toContain("cardOffsetY");
    expect(validateTemplateDefaultConfig({ cardBg: "#123456", mediaScale: 1.2 })).toBeNull();
  });
});

import { pickTemplateDefaultConfig as pickDefaults, validateTemplateDefaultConfig as validateDefaults } from "../packages/template-engine/src/template-defaults";
test("an empty colour left over from another template does not block saving a default", () => {
  // Outputs switched between templates can carry cardBg: "" (unset); it must neither fail nor be saved.
  expect(validateDefaults({ layoutStyle: "music-now-playing", cardBg: "" })).toBeNull();
  expect("cardBg" in pickDefaults({ cardBg: "", cardOffsetY: 10 })).toBe(false);
  expect(pickDefaults({ cardBg: "#0F172A" }).cardBg).toBe("#0F172A");
  expect(validateDefaults({ cardBg: "red" })).toContain("heks enam digit");
});
