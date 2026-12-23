import { expect, test } from "bun:test";
import { acceptsFile, mergeFiles } from "../apps/web/src/lib/file-drop";

/** The app's own drop area (audit D6, 23 Dec 2026): a dragged file passes no dialog, so the same rule is applied here. */
const file = (name: string, type = "", size = 10, lastModified = 1) => ({ name, type, size, lastModified }) as File;
const SOURCE = "video/*,image/*,.pdf";

test("a dragged file follows the rule of the file dialog", () => {
  expect([file("a.jpg", "image/jpeg"), file("a.mp4", "video/mp4"), file("Naskah.PDF", "application/pdf"), file("a.docx", "application/msword"), file("a.mp3", "audio/mpeg")].map((item) => acceptsFile(item, SOURCE)))
    .toEqual([true, true, true, false, false]);
  expect([acceptsFile(file("a.gif", "image/gif"), "image/jpeg,image/png"), acceptsFile(file("a.png", "image/png"), "image/jpeg, image/png"), acceptsFile(file("apa saja", "")), acceptsFile(file("apa saja"), "")]).toEqual([false, true, true, true]);
});

test("a file the computer gives no type goes by its name", () => {
  expect([file("Rekaman.MOV"), file("foto.heic"), file("catatan.txt"), file("tanpa-akhiran")].map((item) => acceptsFile(item, SOURCE))).toEqual([true, true, false, false]);
  expect(acceptsFile(file("Rekaman.MOV"), "image/*")).toBe(false);
});

test("a second choice adds to the first; the same file is not listed twice", () => {
  const first = file("1.jpg", "image/jpeg"), second = file("2.jpg", "image/jpeg"), again = file("1.jpg", "image/jpeg"), edited = file("1.jpg", "image/jpeg", 11, 2);
  expect(mergeFiles([first], [second, again])).toEqual([first, second]);
  expect(mergeFiles([first], [edited])).toHaveLength(2);
  expect(mergeFiles([], [first, again])).toEqual([first]);
});
