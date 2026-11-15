import { expect, test } from "bun:test";
import { axisNote, lockedNote, refusalNote, sayOnce } from "../apps/web/src/lib/canvas-note";

test("an element that moves both ways gets no note", () => {
  expect(axisNote("Logo", { x: true, y: true }, 300, 5)).toBe("");
});

test("an element that only moves up and down says so when it is pulled sideways", () => {
  expect(axisNote("Judul atas", { y: true }, 120, 10)).toBe("Judul atas hanya bisa digeser naik atau turun.");
  expect(axisNote("Judul atas", { y: true }, -120, 10)).toBe("Judul atas hanya bisa digeser naik atau turun.");
});

test("a drag that also goes up or down is not a mistake", () => {
  expect(axisNote("Judul atas", { y: true }, 60, 50)).toBe("");
  expect(axisNote("Judul atas", { y: true }, 0, 200)).toBe("");
});

test("a small sideways wobble stays quiet", () => {
  expect(axisNote("Footer", { y: true }, 20, 0)).toBe("");
});

test("an element that only moves sideways says so when it is pulled up or down", () => {
  expect(axisNote("Pita", { x: true }, 4, -90)).toBe("Pita hanya bisa digeser ke kiri atau kanan.");
});

test("an element the template places says so on any real pull", () => {
  expect(axisNote("Lirik", {}, 0, 60)).toBe("Lirik tidak bisa digeser di sini: letaknya diatur template.");
  expect(axisNote("Lirik", {}, 0, 10)).toBe("");
});

test("a part of a design that cannot be dragged names itself and points at the panel", () => {
  expect(lockedNote("judul")).toBe("Letak judul diatur template, jadi tidak bisa digeser. Pengaturannya ada di panel.");
  expect(lockedNote("kategori")).toBe("Letak kategori diatur template, jadi tidak bisa digeser. Pengaturannya ada di panel.");
  expect(lockedNote("logo")).toContain("Letak logo");
});

test("the page itself and unknown parts get no note", () => {
  expect(lockedNote("warna")).toBe("");
  expect(lockedNote("apa-saja")).toBe("");
});

test("a refusal with its own words waits for a real pull too", () => {
  expect(refusalNote("Lirik di posisi Tengah tidak bisa digeser.", 3, 12)).toBe("");
  expect(refusalNote("Lirik di posisi Tengah tidak bisa digeser.", 3, -40)).toBe("Lirik di posisi Tengah tidak bisa digeser.");
});

test("one drag says its note once", () => {
  const said: string[] = [];
  const from = { dispatchEvent: (event: Event) => { said.push((event as CustomEvent).detail); return true; } } as unknown as Element;
  const press: { noted?: boolean } = {};
  sayOnce(from, press, "");
  sayOnce(from, press, "Footer hanya bisa digeser naik atau turun.");
  sayOnce(from, press, "Footer hanya bisa digeser naik atau turun.");
  expect(said).toEqual(["Footer hanya bisa digeser naik atau turun."]);
});
