import { afterAll, beforeAll, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { BRAND_FONT_LATIN_URL, BRAND_FONT_URL, brandFontFace } from "../packages/template-engine/src/brand";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/** The small fonts in a real browser: the same letters to a fraction of a pixel, and nothing downloaded that is not shown. */
const STATIC = `${import.meta.dir}/../apps/web/static`, ORIGIN = "http://fonts.test";
let browser: any;
beforeAll(async () => { browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] }); });
afterAll(() => browser?.close());

async function open(html: string) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } }), asked: string[] = [];
  await page.route(`${ORIGIN}/**`, (route: any) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({ contentType: "text/html", body: `<!doctype html><meta charset="utf-8">${html}` });
    if (/\.woff2$/.test(path)) asked.push(path);
    return existsSync(`${STATIC}${path}`) ? route.fulfill({ contentType: path.endsWith(".css") ? "text/css" : "font/woff2", body: readFileSync(`${STATIC}${path}`) }) : route.fulfill({ status: 404 });
  });
  await page.goto(`${ORIGIN}/`);
  await page.evaluate(() => document.fonts.ready);
  return { page, asked };
}
const widths = (page: any) => page.locator("[data-m]").evaluateAll((all: HTMLElement[]) => all.map((element) => element.getBoundingClientRect().width));
const TEXT = "Rilis “Frieren” — 24 Desember, pukul 19.30 WIB · Rp1.250.000 (100%) é";

test("the small Inter of the previews measures as the whole one, at every weight and size", async () => {
  const rows = [400, 500, 600, 700, 800, 900].flatMap((weight) => [14, 28, 64, 120].map((size) => `font-weight:${weight};font-size:${size}px`));
  const list = (family: string) => rows.map((style) => `<div><span data-m style="${style};font-family:${family};white-space:nowrap">${TEXT}</span></div><div><span data-m style="${style};font-family:${family};font-variant-numeric:tabular-nums">0123456789</span></div>`).join("");
  const whole = await open(`<style>@font-face{font-family:Whole;src:url(${BRAND_FONT_URL});font-weight:100 900}body{text-rendering:geometricPrecision}</style>${list("Whole")}`);
  const small = await open(`<style>${brandFontFace(BRAND_FONT_URL)}body{text-rendering:geometricPrecision}</style>${list("Inter")}`);
  const [a, b] = [await widths(whole.page), await widths(small.page)];
  expect(a.length).toBe(rows.length * 2);
  expect(Math.max(...a.map((width: number, i: number) => Math.abs(width - b[i])))).toBeLessThan(0.1);
  // Latin words: the whole font stays where it is, also when a preview asks for the family by name.
  await small.page.evaluate(() => Promise.all(["400 64px Inter", "800 64px Inter"].map((font) => document.fonts.load(font))));
  expect(small.asked).toEqual([BRAND_FONT_LATIN_URL]);
}, 30_000);

test("a letter outside Latin brings the whole font, not a system one", async () => {
  const { asked } = await open(`<style>${brandFontFace(BRAND_FONT_URL)}</style><p style="font-family:Inter">Привет, Łódź</p>`);
  expect(asked.sort()).toEqual([BRAND_FONT_LATIN_URL, BRAND_FONT_URL].sort());
}, 30_000);

test("the serif headings and the logo look as they did", async () => {
  const heading = (family: string) => [36, 48, 60].map((size) => `<div><span data-m style="font:400 ${size}px/1.1 ${family};letter-spacing:-.025em;white-space:nowrap">Halo, <em style="font-weight:600">Admin.</em> Kelola konten Anda</span></div>`).join("");
  const logo = (family: string) => [16, 20, 24].map((size) => `<div><span data-m style="font:italic 600 ${size}px ${family}">ngomten</span></div>`).join("");
  const page = (css: string, serif: string, name: string) => open(`<link rel="stylesheet" href="${css}"><style>body{text-rendering:geometricPrecision}</style>${heading(serif)}${logo(name)}`);
  const before = await page("/fonts/google/landing.css", "Newsreader", "Newsreader"), after = await page("/fonts/app/serif.css", "Newsreader", "'Ngomten Wordmark'");
  const [a, b] = [await widths(before.page), await widths(after.page)];
  for (let i = 0; i < a.length; i++) expect(Math.abs(a[i] - b[i])).toBeLessThan(0.4);
  expect(after.asked.length).toBe(3);
  // A page with the logo alone asks for the logo's letters alone.
  const { asked } = await open(`<link rel="stylesheet" href="/fonts/app/serif.css">${logo("'Ngomten Wordmark'")}`);
  expect(asked).toEqual(["/fonts/app/wordmark-v1.woff2"]);
}, 30_000);
