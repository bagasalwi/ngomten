import { expect, test } from "bun:test";
import { resolveEditorialStyles, validateEditorialStyleOverrides } from "../packages/template-engine/src";

test("editorial styles preserve legacy flat fields and accept nested overrides", () => {
  const styles = resolveEditorialStyles({ headlineSize: 72, headlineColor: "#ffffff", logoScale: 1.4 }, "culture-collage");
  expect(styles.headline.fontSize).toBe(72);
  expect(styles.headline.color).toBe("#FFFFFF");
  expect(styles.logoScale).toBe(1.4);

  const nested = resolveEditorialStyles({ headline: { fontFamily: "georgia", fontSize: 54, autoFit: false }, category: { backgroundColor: "#123456" } }, "pop-culture-spotlight");
  expect(nested.headline.fontFamily).toBe("georgia");
  expect(nested.headline.fontSize).toBe(54);
  expect(nested.category.backgroundColor).toBe("#123456");
});

test("editorial style validation rejects unsafe or out of range values", () => {
  expect(validateEditorialStyleOverrides({ headline: { fontSize: 200 } })).toContain("out of range");
  expect(validateEditorialStyleOverrides({ headline: { color: "red" } })).toContain("hex color");
  expect(validateEditorialStyleOverrides({ logoScale: 0.8, logoVisible: false })).toBeNull();
});
