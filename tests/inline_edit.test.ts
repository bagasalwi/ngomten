import { describe, expect, test } from "bun:test";
import { comparableText, editFontSize, editSurface, isDoublePress, isInlineTextTask, matchField, pickField, toggleEmphasis } from "../apps/web/src/lib/inline-edit";

describe("typing in place: which panel field a text in the preview belongs to", () => {
  test("texts compare without emphasis marks, case, spaces or punctuation", () => {
    expect(comparableText("Momen **Terakhir** Naruto")).toBe("momenterakhirnaruto");
    expect(comparableText("  Know Your Culture,  Music ")).toBe("knowyourculturemusic");
    expect(comparableText("©2002 MASASHI KISHIMOTO / 2007")).toBe("2002masashikishimoto2007");
  });

  test("the field with the same text is the one", () => {
    const fields = ["Know Your Culture, Music", "Momen **Terakhir** Naruto dan Jiraiya", "©2002 Masashi Kishimoto"];
    expect(matchField(fields, "MOMEN TERAKHIR NARUTO DAN JIRAIYA")).toBe(1);
    expect(matchField(fields, "©2002 MASASHI KISHIMOTO")).toBe(2);
  });

  test("a row of category chips reads as its field", () => {
    expect(matchField(["Know Your Culture, Music", "Judul"], "Know Your CultureMusic")).toBe(0);
  });

  test("one chip of several, or a text the design adds a prefix to, still finds its field", () => {
    expect(matchField(["Know Your Culture, Music", "Judul lain"], "Music")).toBe(0);
    expect(matchField(["Judul", "Mokultur"], "Sumber: Mokultur")).toBe(1);
  });

  test("the longest containing match wins over a shorter one", () => {
    expect(matchField(["Naruto", "Naruto dan Jiraiya di akhir"], "Naruto dan Jiraiya di akhir cerita")).toBe(1);
  });

  test("no field with that text: nothing is chosen", () => {
    expect(matchField(["Judul", "Sumber"], "Teks lain sama sekali")).toBe(-1);
    expect(matchField(["Judul", ""], "")).toBe(-1);
    expect(matchField([], "Judul")).toBe(-1);
  });

  test("very short texts only match exactly", () => {
    expect(matchField(["Anime terbaik", "VS"], "vs")).toBe(1);
    expect(matchField(["Anime terbaik"], "an")).toBe(-1);
  });
});

describe("typing in place: when it opens", () => {
  test("two presses close in time and place are a double press", () => {
    expect(isDoublePress({ x: 100, y: 100, t: 1000 }, { x: 103, y: 98, t: 1300 })).toBe(true);
  });

  test("a slow second press, or one somewhere else, is not", () => {
    expect(isDoublePress({ x: 100, y: 100, t: 1000 }, { x: 100, y: 100, t: 1600 })).toBe(false);
    expect(isDoublePress({ x: 100, y: 100, t: 1000 }, { x: 140, y: 100, t: 1200 })).toBe(false);
    expect(isDoublePress(null, { x: 100, y: 100, t: 1200 })).toBe(false);
  });

  test("only texts open it", () => {
    expect(["judul", "kategori", "sumber", "teks"].every(isInlineTextTask)).toBe(true);
    expect(["logo", "footer", "media", "kartu", "sisipan", "subtitle"].some(isInlineTextTask)).toBe(false);
  });
});

describe("typing in place: how the field looks", () => {
  test("light text gets a dark surface and dark text a light one", () => {
    expect(editSurface("rgb(255, 255, 255)")).toBe("dark");
    expect(editSurface("rgba(241, 255, 50, 0.9)")).toBe("dark");
    expect(editSurface("rgb(17, 24, 39)")).toBe("light");
    expect(editSurface("#111827")).toBe("light");
    expect(editSurface("not a colour")).toBe("light");
  });

  test("the text is typed at the size it is shown, but never too small to read", () => {
    expect(editFontSize(28, false)).toBe(28);
    expect(editFontSize(6.4, false)).toBe(13);
    // A phone zooms the page when a field's text is under 16 px.
    expect(editFontSize(9, true)).toBe(16);
    expect(editFontSize(40, true)).toBe(40);
  });
});

describe("typing in place: Ctrl + B in a title", () => {
  test("the selection is wrapped in emphasis marks", () => {
    expect(toggleEmphasis("Momen Terakhir Naruto", 6, 14)).toEqual({ value: "Momen **Terakhir** Naruto", start: 8, end: 16 });
  });

  test("a selection that is already marked is unwrapped", () => {
    expect(toggleEmphasis("Momen **Terakhir** Naruto", 8, 16)).toEqual({ value: "Momen Terakhir Naruto", start: 6, end: 14 });
  });

  test("with no selection the word at the cursor is taken", () => {
    expect(toggleEmphasis("Momen Terakhir Naruto", 9, 9)).toEqual({ value: "Momen **Terakhir** Naruto", start: 8, end: 16 });
  });

  test("a cursor between words changes nothing", () => {
    expect(toggleEmphasis("Momen  Naruto", 6, 6)).toEqual({ value: "Momen  Naruto", start: 6, end: 6 });
  });
});

describe("typing in place: choosing the panel field", () => {
  test("a match in the open task wins over the same text elsewhere in the panel", () => {
    expect(pickField({ task: "judul", text: "Naruto" }, ["Naruto"], ["Lain", "Naruto", "Naruto"])).toEqual({ scope: "task", index: 0 });
  });

  test("a text whose task is not open is found in the rest of the panel", () => {
    expect(pickField({ task: "teks", text: "Ringkasan cerita" }, ["Judul"], ["Judul", "Ringkasan cerita"])).toEqual({ scope: "all", index: 1 });
  });

  test("a title, category or source the design shows differently (or a hit box without text) takes the task's first field", () => {
    expect(pickField({ task: "judul", text: "" }, ["Judul asli", "Catatan"], ["Judul asli", "Catatan"])).toEqual({ scope: "task", index: 0 });
    expect(pickField({ task: "sumber", text: "12 Nov 2026" }, ["2026-11-12"], ["Judul", "2026-11-12"])).toEqual({ scope: "task", index: 0 });
  });

  test("other texts are never guessed: without a match nothing opens", () => {
    expect(pickField({ task: "teks", text: "" }, ["Ringkasan", "Kutipan"], ["Ringkasan", "Kutipan"])).toBeNull();
    expect(pickField({ task: "teks", text: "Tidak ada" }, ["Ringkasan"], ["Ringkasan"])).toBeNull();
    expect(pickField({ task: "judul", text: "Apa saja" }, [], ["Lain"])).toBeNull();
  });
});
