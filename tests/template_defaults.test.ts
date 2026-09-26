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

  test("rejects unsafe default values", () => {
    expect(validateTemplateDefaultConfig({ cardBg: "red" })).toContain("cardBg");
    expect(validateTemplateDefaultConfig({ mediaFit: "stretch" })).toContain("mediaFit");
    expect(validateTemplateDefaultConfig({ headlineSize: 200 })).toContain("headlineSize");
    expect(validateTemplateDefaultConfig({ mediaScale: 0.1 })).toContain("mediaScale");
    expect(validateTemplateDefaultConfig({ cardOffsetY: 300 })).toContain("cardOffsetY");
    expect(validateTemplateDefaultConfig({ cardBg: "#123456", mediaScale: 1.2 })).toBeNull();
  });
});
