import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { DURATION, keys, ramp, STEPS, stepAt } from "../site/ngomten/alur/motion.js";

/** The public site (site/ngomten): the create-to-publish film's steps, and both languages of every page. */
const SITE = `${import.meta.dir}/../site/ngomten`;
const page = (path: string) => readFileSync(`${SITE}/${path}`, "utf8");

test("the five steps follow each other without a gap, each with a still inside it", () => {
  expect(STEPS.map((step) => step.id)).toEqual(["buat", "caption", "desain", "render", "tayang"]);
  expect(STEPS[0].from).toBe(0);
  STEPS.forEach((step, i) => {
    if (i) expect(step.from).toBe(STEPS[i - 1].to);
    expect(step.still).toBeGreaterThan(step.from);
    expect(step.still).toBeLessThan(step.to);
    expect(stepAt(step.from)).toBe(i);
    expect(stepAt(step.to - 0.001)).toBe(i);
  });
  expect(STEPS.at(-1)!.to).toBe(DURATION);
});

test("time is all there is: the same second always gives the same place", () => {
  const path = keys([[1, [0, 10]], [2, [4, 20]], [3, [4, 0]]]);
  expect(path(0)).toEqual([0, 10]);
  expect(path(1.5)).toEqual([2, 15]);
  expect(path(9)).toEqual([4, 0]);
  expect([ramp(0, 1, 2), ramp(1.5, 1, 2), ramp(5, 1, 2)]).toEqual([0, 0.5, 1]);
});

test("the home page has one clip and one text for each step, and the scene's address", () => {
  const flow = page("index.html").match(/<section class="flow"[\s\S]*?<\/section>/)![0];
  expect(flow.match(/<li>/g)!.length).toBe(STEPS.length);
  expect(flow.match(/<button type="button">/g)!.length).toBe(STEPS.length);
  expect(flow).toContain('data-scene="assets/alur-scene.js"');
  // The ruler in the stylesheet has one mark a second.
  expect(page("site.css")).toContain(`calc(100% / ${DURATION})`);
});

test("every text of the site is there in both languages", () => {
  for (const path of ["index.html", "panduan/index.html"]) {
    const html = page(path);
    const count = (lang: string) => html.match(new RegExp(`data-l="${lang}"`, "g"))!.length;
    expect([path, count("id")]).toEqual([path, count("en")]);
  }
});
