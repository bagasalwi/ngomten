import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { DURATION, STEPS } from "../site/ngomten/alur/motion.js";
const { chromium } = createRequire(new URL("../apps/web/package.json", import.meta.url))("playwright");

/**
 * The player of the create-to-publish film on the public site, with a stand-in for the 3D scene that
 * writes down what it is asked to show. The film itself is judged by eye (site/ngomten/README.md).
 */
const SITE = `${import.meta.dir}/../site/ngomten`, FONTS = `${import.meta.dir}/../apps/web/static/fonts`, ORIGIN = "http://site.test";
const SCENE = `export async function createFlow(canvas, options) {
  window.film = { draws: 0, at: 0, looks: [options] };
  return { draw(t) { film.draws++; film.at = t; }, resize() {}, setLook(look) { film.looks.push(look); }, setSway() {}, slower: () => false };
}`;
let browser: any, player = "";
beforeAll(async () => {
  const built = await Bun.build({ entrypoints: [`${SITE}/alur/player.js`], format: "iife" });
  player = await built.outputs[0].text();
  browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}), args: ["--no-sandbox"] });
});
afterAll(() => browser?.close());

async function open({ webgl = true, scene = SCENE as string | null, width = 1280, ...context }: any = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, locale: "id-ID", ...context });
  const asked: string[] = [];
  await page.addInitScript((webgl: boolean) => {
    const real = HTMLCanvasElement.prototype.getContext as any;
    (HTMLCanvasElement.prototype as any).getContext = function (kind: string, ...rest: any[]) { return kind === "webgl2" ? (webgl ? { getExtension: () => null } : null) : real.call(this, kind, ...rest); };
  }, webgl);
  await page.route(`${ORIGIN}/**`, (route: any) => {
    const path = new URL(route.request().url()).pathname;
    asked.push(path);
    if (path === "/") return route.fulfill({ contentType: "text/html", body: readFileSync(`${SITE}/index.html`, "utf8") });
    if (path === "/assets/site.css") return route.fulfill({ contentType: "text/css", body: readFileSync(`${SITE}/site.css`, "utf8") });
    if (path === "/assets/site.js") return route.fulfill({ contentType: "text/javascript", body: readFileSync(`${SITE}/site.js`, "utf8") });
    if (path === "/assets/alur.js") return route.fulfill({ contentType: "text/javascript", body: player });
    if (path === "/assets/fonts/inter-latin.woff2") return route.fulfill({ contentType: "font/woff2", body: readFileSync(`${FONTS}/app/inter-latin-v1.woff2`) });
    if (path === "/assets/alur-scene.js" && scene) return route.fulfill({ contentType: "text/javascript", body: scene });
    return route.fulfill({ status: 404 });
  });
  await page.goto(`${ORIGIN}/`);
  const flow = page.locator("#alur"), clip = (i: number) => flow.locator(".flow-steps button").nth(i);
  const look = () => flow.evaluate((el: HTMLElement) => el.scrollIntoView({ behavior: "instant" })); // the page itself scrolls smoothly
  const at = () => page.evaluate(() => (window as any).film.at);
  const draws = () => page.evaluate(() => (window as any).film.draws);
  const ready = () => page.waitForSelector("#alur.is-ready");
  const row = async () => { const [a, b] = [await clip(0).boundingBox(), await clip(4).boundingBox()]; return { x: a.x, y: a.y + a.height / 2, width: b.x + b.width - a.x }; };
  return { page, flow, clip, look, at, draws, ready, row, asked };
}

describe("the film's player", () => {
  test("fetches the scene only when the section comes near, plays while it is in view and rests outside it", async () => {
    const { page, look, draws, at, ready, asked } = await open({ height: 500 });
    await page.waitForTimeout(200);
    await look();
    await ready();
    expect(asked).toContain("/assets/alur-scene.js");
    const first = await at();
    await page.waitForTimeout(400);
    expect(await at()).toBeGreaterThan(first);
    await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: "instant" }));
    await page.waitForTimeout(250);
    const resting = await draws();
    await page.waitForTimeout(300);
    expect(await draws()).toBe(resting);
    await look();
    await page.waitForTimeout(300);
    expect(await draws()).toBeGreaterThan(resting);
    await page.close();
  }, 30_000);

  test("a clip jumps to its step; paused, to the still that shows it", async () => {
    const { page, flow, clip, look, at, ready } = await open();
    await look();
    await ready();
    await clip(3).click();
    await page.waitForTimeout(950);
    expect(await at()).toBeGreaterThanOrEqual(STEPS[3].from);
    expect(await at()).toBeLessThan(STEPS[3].to);
    expect(await clip(3).getAttribute("aria-current")).toBe("step");
    await flow.locator("[data-flow-play]").click();
    expect(await flow.locator("[data-flow-play]").getAttribute("aria-label")).toBe("Putar animasi");
    await clip(1).click();
    await page.waitForTimeout(950);
    expect(await at()).toBeCloseTo(STEPS[1].still, 3);
    await page.waitForTimeout(200);
    expect(await at()).toBeCloseTo(STEPS[1].still, 3);
    // From the keyboard: arrows walk along the clips and take the film with them.
    await clip(1).focus();
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(950);
    expect(await clip(2).evaluate((el: HTMLElement) => el === document.activeElement)).toBe(true);
    expect(await at()).toBeCloseTo(STEPS[2].still, 3);
    await page.close();
  }, 30_000);

  test("dragging along the clips scrubs, and the drag is not taken for a click", async () => {
    const { page, flow, look, at, ready, row } = await open();
    await look();
    await ready();
    await flow.locator("[data-flow-play]").click();
    const { x, y, width } = await row();
    await page.mouse.move(x + width * 0.1, y);
    await page.mouse.down();
    await page.mouse.move(x + width * 0.4, y, { steps: 4 });
    expect(await at()).toBeCloseTo(DURATION * 0.4, 0);
    await page.mouse.move(x + width * 0.9, y + 90, { steps: 4 });
    expect(await at()).toBeCloseTo(DURATION * 0.9, 0);
    await page.mouse.up();
    await page.waitForTimeout(700);
    expect(await at()).toBeCloseTo(DURATION * 0.9, 0);
    await page.close();
  }, 30_000);

  test("follows the page's language and theme", async () => {
    const { page, look, ready } = await open({ colorScheme: "light" });
    await look();
    await ready();
    const last = () => page.evaluate(() => { const { lang, dark } = (window as any).film.looks.at(-1); return { lang, dark }; });
    expect(await last()).toEqual({ lang: "id", dark: false });
    await page.click('[data-set-lang="en"]');
    expect(await last()).toEqual({ lang: "en", dark: false });
    await page.click("[data-theme-toggle]");
    expect(await last()).toEqual({ lang: "en", dark: true });
    await page.close();
  }, 30_000);

  test("with reduced motion it stands still until it is asked to move", async () => {
    const { page, flow, clip, look, at, ready } = await open({ reducedMotion: "reduce" });
    await look();
    await ready();
    expect(await at()).toBe(STEPS[0].still);
    await clip(4).click();
    expect(await at()).toBe(STEPS[4].still);
    await flow.locator("[data-flow-play]").click();
    await page.waitForTimeout(300);
    expect(await at()).toBeGreaterThan(STEPS[4].still);
    await page.close();
  }, 30_000);

  test("a device that cannot keep up gets the lowest quality, then stills it can step through", async () => {
    const crawl = SCENE.replace("film.draws++;", "film.draws++; const end = performance.now() + 170; while (performance.now() < end);").replace("slower: () => false", "slower: () => (window.film.slower = (window.film.slower || 0) + 1) < 3");
    const { page, flow, clip, look, at, ready } = await open({ scene: crawl });
    await look();
    await ready();
    await page.waitForSelector('[data-flow-play][aria-label="Putar animasi"]', { timeout: 8000 });
    expect(await page.evaluate(() => (window as any).film.slower)).toBeGreaterThanOrEqual(3);
    expect(await at()).toBe(STEPS[0].still);
    await clip(3).click();
    await page.waitForFunction((still: number) => (window as any).film.at === still, STEPS[3].still, { timeout: 5000 });
    expect(await flow.locator(".flow-tools").isVisible()).toBe(true);
    await page.close();
  }, 30_000);

  test("without WebGL, or when the scene does not arrive, the picture and all five texts stay", async () => {
    for (const how of [{ webgl: false }, { scene: null }]) {
      const { page, flow, look } = await open({ ...how, width: 390 });
      await look();
      await page.waitForFunction(() => !document.getElementById("alur")!.classList.contains("is-live"));
      expect(await flow.locator(".flow-poster").evaluateAll((all: HTMLElement[]) => all.filter((el) => getComputedStyle(el).display !== "none" && getComputedStyle(el).opacity === "1").length)).toBe(1);
      expect(await flow.locator(".flow-tools").isVisible()).toBe(false);
      const texts = await flow.locator('.flow-steps p[data-l="id"]').evaluateAll((all: HTMLElement[]) => all.map((el) => [getComputedStyle(el).opacity, el.getBoundingClientRect().height > 20]));
      expect(texts).toEqual(Array(5).fill(["1", true]));
      await page.close();
    }
  }, 30_000);

  test("on a phone one text stands under the clips, every label fits and nothing is wider than the screen", async () => {
    for (const [width, english] of [[360, false], [360, true], [430, false]] as const) {
      const { page, flow, look, ready } = await open({ width, height: 800, hasTouch: true, isMobile: true });
      await page.evaluate(() => document.fonts.load('600 12px "Inter"'));
      if (english) await page.evaluate(() => (document.querySelector('[data-set-lang="en"]') as HTMLElement).click());
      await look();
      await ready();
      const lang = english ? "en" : "id";
      expect(await flow.locator(`.flow-steps p[data-l="${lang}"]`).evaluateAll((all: HTMLElement[]) => all.filter((el) => getComputedStyle(el).opacity === "1").length)).toBe(1);
      const cut = await flow.locator(".flow-steps button").evaluateAll((all: HTMLElement[]) => all.flatMap((el) => {
        const text = document.createRange();
        text.selectNodeContents([...el.children].find((child) => getComputedStyle(child).display !== "none") ?? el);
        return text.getBoundingClientRect().right > el.getBoundingClientRect().right - 1 ? [el.innerText] : [];
      }));
      expect([width, lang, cut]).toEqual([width, lang, []]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      await page.close();
    }
  }, 30_000);
});
