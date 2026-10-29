import { describe, expect, test } from "bun:test";
import { sliceText, wellFormedJson, wellFormedText } from "../packages/shared/src/well-formed";

describe("AI request text is well-formed", () => {
  const emoji = "Speed 🤯👀 maimai";
  test("a cut in the middle of an emoji keeps no half of it", () => {
    const cut = emoji.slice(0, 7); // "Speed " + the first half of 🤯
    expect(wellFormedText(cut)).toBe("Speed ");
    expect(sliceText(emoji, 7)).toBe("Speed ");
    expect(sliceText(emoji, 8)).toBe("Speed 🤯");
    expect(sliceText("pendek", 50)).toBe("pendek");
  });
  test("the JSON body has no lone surrogate escape (strict parsers refuse it)", () => {
    const body = wellFormedJson({ messages: [{ role: "user", content: emoji.slice(0, 7) + " lanjut" }], n: 1 });
    expect(body).not.toMatch(/\\ud[89ab][0-9a-f]{2}(?!\\udc)/i);
    expect(JSON.parse(body).messages[0].content).toBe("Speed  lanjut");
    expect(JSON.parse(wellFormedJson({ text: emoji })).text).toBe(emoji);
  });
});
