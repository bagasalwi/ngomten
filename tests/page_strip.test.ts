import { describe, expect, test } from "bun:test";
import { dropIndex, lookOnto, movePage, orderToRestore, pageBefore, pickPages, resolvePageId } from "../apps/web/src/lib/page-strip";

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

describe("the page strip: where a removed page goes back", () => {
  test("after the page it followed, under whatever name that one has now", () => {
    expect(pageBefore(["a", "b"], ["a", "b", "d"], new Map())).toBe("b");
    expect(pageBefore(["a", "old"], ["a", "new", "d"], new Map([["old", "new"]]))).toBe("new");
  });
  test("when that page is gone too, after the nearest one before it", () => {
    expect(pageBefore(["a", "b", "c"], ["a", "x", "d"], new Map())).toBe("a");
  });
  test("first when nothing that stood before it is left", () => {
    expect(pageBefore([], ["b", "c"], new Map())).toBe("");
    expect(pageBefore(["a"], ["b", "c"], new Map())).toBe("");
  });
});

describe("the page strip: picking several pages", () => {
  const ids = ["a", "b", "c", "d", "e"];
  test("a plain click picks that page alone", () => {
    expect(pickPages(["a", "c"], ids, "d", "a", "one")).toEqual({ selection: ["d"], anchor: "d" });
  });
  test("Ctrl + click adds a page, in the strip's order, and takes it out again", () => {
    expect(pickPages(["c"], ids, "a", "c", "toggle")).toEqual({ selection: ["a", "c"], anchor: "a" });
    expect(pickPages(["a", "c"], ids, "a", "a", "toggle")).toEqual({ selection: ["c"], anchor: "a" });
  });
  test("the last picked page cannot be taken out: one page is always open", () => {
    expect(pickPages(["c"], ids, "c", "c", "toggle").selection).toEqual(["c"]);
  });
  test("Shift + click picks everything from the last clicked page to this one, either way", () => {
    expect(pickPages(["b"], ids, "d", "b", "range")).toEqual({ selection: ["b", "c", "d"], anchor: "b" });
    expect(pickPages(["d"], ids, "b", "d", "range")).toEqual({ selection: ["b", "c", "d"], anchor: "d" });
  });
  test("a range from a page that is gone starts at the clicked page", () => {
    expect(pickPages(["x"], ids, "c", "x", "range")).toEqual({ selection: ["c"], anchor: "c" });
  });
});

describe("a page's look on another page", () => {
  const look = { accent: "#FF0000", headline: { fontSize: 96, autoFit: false, weight: 800 }, elementOffsets: { headline: { x: 0, y: 40 } }, logo: "dual" };
  test("a page of the same kind takes the whole look, positions and title size included", () => {
    expect(lookOnto(look, { headline: { fontSize: 60 } }, true)).toEqual(look);
  });
  test("a page of another kind takes the look but keeps its own positions and title size", () => {
    const own = { headline: { fontSize: 60, autoFit: true, weight: 500 }, elementOffsets: { headline: { x: 0, y: -10 } }, accent: "#000000" };
    expect(lookOnto(look, own, false)).toEqual({ accent: "#FF0000", logo: "dual", headline: { weight: 800, fontSize: 60, autoFit: true }, elementOffsets: { headline: { x: 0, y: -10 } } });
  });
  test("a page of another kind without positions or a title size of its own gets none", () => {
    expect(lookOnto(look, {}, false)).toEqual({ accent: "#FF0000", logo: "dual", headline: { weight: 800 } });
  });
  test("the copied look is not shared with the page it came from", () => {
    const pasted = lookOnto(look, {}, true);
    pasted.headline.fontSize = 10;
    expect(look.headline.fontSize).toBe(96);
  });
});
