import { describe, expect, test } from "bun:test";
import { orderForPosting } from "../apps/web/src/lib/publish-outputs";

// Buat post → Konten: renders not yet posted first, filtered by what is typed.
const outputs = [
  { outputId: "a", title: "Frieren", name: "Reels Card", posted: true },
  { outputId: "b", title: "Doom halal", name: "Classic White", posted: false },
  { outputId: "c", title: "One Piece", name: "Kutipan", posted: true },
  { outputId: "d", title: "Jujutsu", name: "Reels Card", posted: false },
];

describe("orderForPosting", () => {
  test("unposted first, the rest after, each in their own order", () => {
    expect(orderForPosting(outputs, "").map((o) => o.outputId)).toEqual(["b", "d", "a", "c"]);
  });
  test("filters by title or design name, case and spaces ignored", () => {
    expect(orderForPosting(outputs, "  frie ").map((o) => o.outputId)).toEqual(["a"]);
    expect(orderForPosting(outputs, "reels card").map((o) => o.outputId)).toEqual(["d", "a"]);
    expect(orderForPosting(outputs, "tidak ada")).toEqual([]);
  });
});
