import { describe, expect, test } from "bun:test";
import { frequentTemplateIds, orderByUsage } from "../apps/web/src/lib/template-usage";

describe("Sering dipakai", () => {
  const usage = { reels_white: 95, reels_card: 48, single: 8, quote: 1, cinema: 2, spotlight: 3 };
  test("at most four templates used at least twice, most used first", () => {
    expect(frequentTemplateIds(usage)).toEqual(["reels_white", "reels_card", "single", "spotlight"]);
    expect(frequentTemplateIds({ quote: 1 })).toEqual([]);
    expect(frequentTemplateIds(null)).toEqual([]);
  });
  test("frequent ones go first, the rest keep their order", () => {
    const items = ["quote", "cinema", "reels_card", "news", "single"].map((id) => ({ id }));
    expect(orderByUsage(items, (item) => item.id, usage).map((item) => item.id)).toEqual(["reels_card", "single", "quote", "cinema", "news"]);
    expect(orderByUsage(items, (item) => item.id, {}).map((item) => item.id)).toEqual(["quote", "cinema", "reels_card", "news", "single"]);
  });
});
