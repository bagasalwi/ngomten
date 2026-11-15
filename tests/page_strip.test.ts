import { describe, expect, test } from "bun:test";
import { dropIndex, movePage, orderToRestore, resolvePageId } from "../apps/web/src/lib/page-strip";

const cards = [0, 1, 2, 3].map((i) => ({ left: i * 110, width: 100 })); // middles at 50, 160, 270, 380

describe("the page strip: moving a page", () => {
  test("a page moves to the place it is dropped on, the others close up", () => {
    expect(movePage(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(movePage(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
  });
  test("a drop on its own place, or outside the strip's pages, changes nothing", () => {
    const ids = ["a", "b", "c"];
    expect(movePage(ids, 1, 1)).toBe(ids);
    expect(movePage(ids, 5, 0)).toBe(ids);
    expect(movePage(ids, 0, 9)).toEqual(["b", "c", "a"]);
  });
});

describe("the page strip: where a dragged page lands", () => {
  test("the pointer past the middle of a page puts the dragged page after it", () => {
    expect(dropIndex(cards, 165, 0)).toBe(1);
    expect(dropIndex(cards, 155, 0)).toBe(0);
  });
  test("before the first page and after the last one", () => {
    expect(dropIndex(cards, -40, 2)).toBe(0);
    expect(dropIndex(cards, 900, 1)).toBe(3);
  });
  test("over its own place the page stays", () => {
    expect(dropIndex(cards, 270, 2)).toBe(2);
    expect(dropIndex(cards, 215, 2)).toBe(2);
  });
});

describe("the page strip: undo after pages came and went", () => {
  test("a page that was deleted and brought back answers to its old name", () => {
    const aliases = new Map([["old", "mid"], ["mid", "new"]]);
    expect(resolvePageId(aliases, "old")).toBe("new");
    expect(resolvePageId(aliases, "other")).toBe("other");
  });
  test("an alias that loops does not hang", () => {
    expect(resolvePageId(new Map([["a", "b"], ["b", "a"]]), "a")).toMatch(/^[ab]$/);
  });
  test("an earlier order is restored for the pages that still exist; newer pages keep their place after them", () => {
    expect(orderToRestore(["c", "a", "b"], ["a", "b", "c"], new Map())).toEqual(["c", "a", "b"]);
    expect(orderToRestore(["c", "gone", "a"], ["a", "x", "c"], new Map())).toEqual(["c", "a", "x"]);
    expect(orderToRestore(["old", "a"], ["a", "new"], new Map([["old", "new"]]))).toEqual(["new", "a"]);
  });
});
