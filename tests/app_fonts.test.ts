import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { Glob } from "bun";
import { BRAND_FONT_LATIN_URL, BRAND_FONT_URL, brandFontFace } from "../packages/template-engine/src/brand";

/**
 * What a first visit downloads in fonts. Before 23 Dec 2026 the Dashboard took 319 KB and an editor
 * 405 KB: the whole of Newsreader for a greeting and a logo, and a second, whole Inter of 344 KB.
 */
const STATIC = `${import.meta.dir}/../apps/web/static`, SRC = `${import.meta.dir}/../apps/web/src`;
type Face = { family: string; style: string; weight: string; file: string; range: string };
const faces = (css: string): Face[] => [...css.matchAll(/@font-face\s*\{([^}]+)\}/g)].map(([, body]) => {
  const of = (key: string) => new RegExp(`${key}:\\s*([^;]+)`).exec(body)?.[1].trim() ?? "";
  return { family: of("font-family").replace(/['"]/g, ""), style: of("font-style") || "normal", weight: of("font-weight"), file: /url\(['"]?([^'")]+)/.exec(body)![1], range: of("unicode-range") };
});
const kb = (file: string) => statSync(`${STATIC}${file}`).size / 1024;
/** Code points of a unicode-range, as [from, to]. */
const spans = (range: string) => range.split(",").map((part) => { const [from, to] = part.trim().slice(2).split("-"); return [parseInt(from, 16), parseInt(to ?? from, 16)] as [number, number]; }).sort((a, b) => a[0] - b[0]);
const holds = (range: string, char: string) => !range || spans(range).some(([from, to]) => char.codePointAt(0)! >= from && char.codePointAt(0)! <= to);

const linked = [...readFileSync(`${SRC}/app.html`, "utf8").matchAll(/<link href="(\/fonts\/[^"]+\.css)" rel="stylesheet">/g)].map((match) => match[1]);
const pageFaces = linked.flatMap((css) => faces(readFileSync(`${STATIC}${css}`, "utf8")));
/** The files a page downloads for ordinary words in this family. */
const needed = (family: string, style = "normal") => [...new Set(pageFaces.filter((face) => face.family === family && face.style === style && holds(face.range, "a")).map((face) => face.file))];

describe("the fonts of the app's own pages", () => {
  test("every stylesheet in app.html points at files that exist", () => {
    expect(linked.length).toBeGreaterThan(0);
    for (const face of pageFaces) expect([face.file, existsSync(`${STATIC}${face.file}`)]).toEqual([face.file, true]);
  });
  test("text is one small Inter, the logo a few letters of its own", () => {
    expect(needed("Inter").map(kb).reduce((sum, size) => sum + size, 0)).toBeLessThan(50);
    expect(needed("Ngomten Wordmark", "italic").map(kb)).toEqual([expect.any(Number)]);
    expect(kb(needed("Ngomten Wordmark", "italic")[0])).toBeLessThan(6);
    // The logo does not pull in the serif of the headings.
    expect(readFileSync(`${SRC}/lib/components/shell/Wordmark.svelte`, "utf8")).not.toContain("font-serif");
  });
  test("the serif headings (greeting, login) are cut to the weights and sizes they are set in", () => {
    const roman = needed("Newsreader"), italic = needed("Newsreader", "italic");
    expect([roman.length, italic.length]).toEqual([1, 1]);
    expect(kb(roman[0]) + kb(italic[0])).toBeLessThan(90);
    // A name outside plain Latin still finds its letters.
    for (const style of ["normal", "italic"]) expect(pageFaces.some((face) => face.family === "Newsreader" && face.style === style && holds(face.range, "Ł"))).toBe(true);
  });
  test("no component brings a second copy of a font the pages have", () => {
    const own = [...new Glob("**/*.{svelte,css}").scanSync(SRC)].filter((file) => /@font-face[^}]*(?:InterVariable|\/fonts\/google\/s\/inter)/.test(readFileSync(`${SRC}/${file}`, "utf8")));
    expect(own).toEqual([]);
  });
});

describe("the Inter of a reels design", () => {
  test("a preview loads the small file, and the whole one only for a letter outside it", () => {
    const [whole, small] = faces(brandFontFace(BRAND_FONT_URL));
    expect([whole.file, small.file]).toEqual([BRAND_FONT_URL, BRAND_FONT_LATIN_URL]);
    expect(kb(small.file)).toBeLessThan(80);
    for (const char of "Aa09 .,“”‘’—…·×©™é→") expect([char, holds(small.range, char), holds(whole.range, char)]).toEqual([char, true, false]);
    for (const char of "ŁЖΩ★ệ") expect([char, holds(small.range, char), holds(whole.range, char)]).toEqual([char, false, true]);
    // Together every character exactly once: none drawn by a system font that the render draws in Inter.
    const all = [...spans(whole.range), ...spans(small.range)].sort((a, b) => a[0] - b[0]);
    expect(all[0][0]).toBe(0);
    expect(all.at(-1)![1]).toBe(0x10ffff);
    for (let i = 1; i < all.length; i++) expect(all[i][0]).toBe(all[i - 1][1] + 1);
  });
  test("a render gets the whole font it is handed, as before", () => {
    expect(brandFontFace("data:font/woff2;base64,AA")).toBe("@font-face{font-family:Inter;src:url('data:font/woff2;base64,AA') format('woff2');font-weight:100 900;font-display:block}");
  });
  test("the reels designs all ask for it this one way", () => {
    const engine = `${import.meta.dir}/../packages/template-engine/src`;
    const byHand = [...new Glob("*.ts").scanSync(engine)].filter((file) => file !== "brand.ts" && /@font-face\{font-family:Inter;src:url\('\$\{/.test(readFileSync(`${engine}/${file}`, "utf8")));
    expect(byHand).toEqual([]);
  });
});
