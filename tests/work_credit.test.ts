import { expect, test } from "bun:test";
import { workCreditLine } from "../packages/shared/src/source-post";

/** "Sumber: <karya>": the line people wrote by hand on a third of the reels, offered from the caption's own data. */
test("the work the caption names, without its Japanese name in brackets", () => {
  expect(workCreditLine("X-Men: First Class")).toBe("Sumber: X-Men: First Class");
  expect(workCreditLine("Frieren: Beyond Journey's End Season 2 (葬送のフリーレン 第2期)")).toBe("Sumber: Frieren: Beyond Journey's End Season 2");
  // A year or an edition belongs to the name.
  expect(workCreditLine("  Dune (2021) ")).toBe("Sumber: Dune (2021)");
});

test("no line without a name", () => {
  for (const title of ["", "TBA", "Belum diumumkan", "-", null, undefined, 3]) expect(workCreditLine(title)).toBe("");
});
