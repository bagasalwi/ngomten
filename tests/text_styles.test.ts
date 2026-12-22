import { expect, test } from "bun:test";
import { TEXT_STYLE_MAX, addTextStyle, applyTextStyle, normalizeTextStyles, removeTextStyle, textStyleOf, usesTextStyle } from "../apps/web/src/lib/text-styles";

const config = { headline: "Judul", headlineSize: 72, headlineColor: "#f1ff32", headlineLineHeight: 1.1, headlineLetterSpacing: -1.2, cardBg: "#000000" };

test("a saved style is the title's size, colour and spacing under a name, nothing else", () => {
  const style = textStyleOf(config, "  Judul besar  ");
  expect(style).toMatchObject({ name: "Judul besar", headlineSize: 72, headlineColor: "#F1FF32", headlineLineHeight: 1.1, headlineLetterSpacing: -1.2 });
  expect(Object.keys(style!).sort()).toEqual(["headlineColor", "headlineLetterSpacing", "headlineLineHeight", "headlineSize", "id", "name"]);
});

test("a title without settings of its own is saved with the editor's defaults", () => {
  expect(textStyleOf({}, "Biasa")).toMatchObject({ headlineSize: 64, headlineColor: "", headlineLineHeight: 1.14, headlineLetterSpacing: -0.8 });
});

test("a style needs a name", () => {
  expect(textStyleOf(config, "   ")).toBeNull();
});

test("applying a style changes only the title's look", () => {
  const style = textStyleOf(config, "Judul besar")!;
  expect(applyTextStyle(style)).toEqual({ headlineSize: 72, headlineColor: "#F1FF32", headlineLineHeight: 1.1, headlineLetterSpacing: -1.2 });
});

test("a title that looks like a saved style is marked as using it", () => {
  const style = textStyleOf(config, "Judul besar")!;
  expect(usesTextStyle(config, style)).toBe(true);
  expect(usesTextStyle({ ...config, headlineSize: 60 }, style)).toBe(false);
});

test("saving under a name that exists replaces that style; a new name is added at the end", () => {
  const first = textStyleOf(config, "Judul besar")!;
  const again = textStyleOf({ ...config, headlineSize: 80 }, "judul BESAR")!;
  const other = textStyleOf(config, "Kecil")!;
  const list = addTextStyle(addTextStyle(addTextStyle([], first), other), again);
  expect(list.map((style) => [style.name, style.headlineSize])).toEqual([["judul BESAR", 80], ["Kecil", 72]]);
});

test("a workspace keeps at most twelve styles: the list is full, nothing is dropped silently", () => {
  let list = Array.from({ length: TEXT_STYLE_MAX }, (_, i) => textStyleOf(config, `Gaya ${i + 1}`)!);
  const next = addTextStyle(list, textStyleOf(config, "Satu lagi")!);
  expect(next).toBe(list);
});

test("removing a style", () => {
  const a = textStyleOf(config, "A")!, b = textStyleOf(config, "B")!;
  expect(removeTextStyle([a, b], a.id).map((style) => style.name)).toEqual(["B"]);
});

test("what is stored is cleaned: bad entries go, numbers stay in the editor's ranges", () => {
  const raw = { styles: [
    { id: "ts_1", name: "Baik", headlineSize: 72, headlineColor: "#f1ff32", headlineLineHeight: 1.1, headlineLetterSpacing: -1 },
    { id: "ts_2", name: "Terlalu besar", headlineSize: 500, headlineColor: "merah", headlineLineHeight: 9, headlineLetterSpacing: -40 },
    { id: "x", name: "", headlineSize: 60 },
    "bukan gaya",
  ] };
  const list = normalizeTextStyles(raw);
  expect(list.map((style) => style.name)).toEqual(["Baik", "Terlalu besar"]);
  // The widest editor's ends: each editor brings a style into its own range when it is used.
  expect(list[1]).toMatchObject({ headlineSize: 220, headlineColor: "", headlineLineHeight: 2, headlineLetterSpacing: -6 });
  expect(normalizeTextStyles(null)).toEqual([]);
  expect(normalizeTextStyles({ styles: "x" })).toEqual([]);
});
