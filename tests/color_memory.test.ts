import { expect, test } from "bun:test";
import { brandColors, colorChoices, normalHex, rememberColor } from "../apps/web/src/lib/color-memory";

test("a colour is kept as six upper-case hex digits", () => {
  expect(normalHex("#a51d2d")).toBe("#A51D2D");
  expect(normalHex("a51d2d")).toBe("#A51D2D");
  expect(normalHex("#A51D2Dcc")).toBe("#A51D2D");
  expect(normalHex("red")).toBe("");
  expect(normalHex(undefined)).toBe("");
});

test("the colour used last comes first, and is listed once", () => {
  expect(rememberColor(["#111111", "#222222"], "#333333")).toEqual(["#333333", "#111111", "#222222"]);
  expect(rememberColor(["#111111", "#222222"], "#222222")).toEqual(["#222222", "#111111"]);
});

test("only the last eight colours are kept", () => {
  const nine = Array.from({ length: 9 }, (_, i) => `#00000${i}`);
  const list = nine.reduce((kept, color) => rememberColor(kept, color), [] as string[]);
  expect(list).toHaveLength(8);
  expect(list[0]).toBe("#000008");
  expect(list).not.toContain("#000000");
});

test("something that is not a colour is not remembered", () => {
  expect(rememberColor(["#111111"], "biru")).toEqual(["#111111"]);
});

test("the brand's colours, each once, with their names", () => {
  expect(brandColors({ accent: "#f1ff32", ink: "#11110F", highlight: "#F1FF32" })).toEqual([{ color: "#F1FF32", label: "Aksen brand" }, { color: "#11110F", label: "Tinta brand" }]);
  expect(brandColors({ accent: "", ink: "", highlight: "" })).toEqual([]);
  expect(brandColors(null)).toEqual([]);
});

test("the choices under a colour field: the brand first, then the last colours that are not the brand's", () => {
  const choices = colorChoices({ accent: "#F1FF32", ink: "#11110F", highlight: "" }, ["#11110F", "#B7442B", "#FFFFFF"]);
  expect(choices.map((choice) => choice.color)).toEqual(["#F1FF32", "#11110F", "#B7442B", "#FFFFFF"]);
  expect(choices[2]).toEqual({ color: "#B7442B", label: "Terakhir dipakai" });
});
