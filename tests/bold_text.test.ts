import { expect, test } from "bun:test";
import { fromRuns, toRuns } from "../apps/web/src/lib/bold-text";

test("a title is read the way the designs read it", () => {
  expect(toRuns("Momen **Ichigo & Aizen** di TYBW")).toEqual([{ text: "Momen ", bold: false }, { text: "Ichigo & Aizen", bold: true }, { text: " di TYBW", bold: false }]);
  expect(toRuns("tanpa tanda")).toEqual([{ text: "tanpa tanda", bold: false }]);
  expect(toRuns("")).toEqual([]);
  // What a design prints as it stands (a star that closes nothing) stays visible here too.
  expect(toRuns("5 ** 2 dan a*")).toEqual([{ text: "5 ** 2 dan a*", bold: false }]);
});

test("reading and writing gives the same title back", () => {
  for (const value of ["", "Halo", "**Semua**", "a **b** c **d**", "**a** **b**", "Baris satu\nbaris **dua**", "5 ** 2", "Bintang * satu", "“**Kutip**”, katanya"]) expect(fromRuns(toRuns(value))).toBe(value);
});

test("spaces and line breaks stay outside the marks, so every design still sees the bold", () => {
  expect(fromRuns([{ text: "a", bold: false }, { text: " b ", bold: true }, { text: "c", bold: false }])).toBe("a **b** c");
  expect(fromRuns([{ text: "satu\ndua", bold: true }])).toBe("**satu**\n**dua**");
  expect(fromRuns([{ text: "  ", bold: true }, { text: "x", bold: false }])).toBe("  x");
  // Neighbours join: bold typed in two goes is one bold phrase.
  expect(fromRuns([{ text: "dua ", bold: true }, { text: "kata", bold: true }])).toBe("**dua kata**");
  // A star inside would end the bold early: the words are kept, without marks.
  expect(fromRuns([{ text: "a*b", bold: true }])).toBe("a*b");
});
