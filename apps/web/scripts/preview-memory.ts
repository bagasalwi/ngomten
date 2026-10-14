// Editor preview memory check: types into one text field per iframe template and reports how much
// the tab's renderer memory (RSS, native included) grows. Run against a build served on its own port
// with the preview database (never production):
//
//   cd apps/web && MOKUSOCIAL_BUILD_DIR=build-memtest bun run build
//   PORT=3180 HOST=127.0.0.1 ORIGIN=http://127.0.0.1:3180 bun --env-file=/home/ubuntu/mokusocial/.env.preview build-memtest/index.js &
//   bun --env-file=/home/ubuntu/mokusocial/.env.preview scripts/preview-memory.ts seed      # once: Now Playing, Quote, Compare, Facts outputs
//   bun --env-file=/home/ubuntu/mokusocial/.env.preview scripts/preview-memory.ts [--json out.json] [template ids…]
//   bun --env-file=/home/ubuntu/mokusocial/.env.preview scripts/preview-memory.ts cleanup   # removes the seeded outputs
//
// Classic White (inline DOM, no iframe) runs as the reference. Per template: a fresh persistent Chromium profile (unique user-data-dir), every non-GET request
// aborted (nothing saves), the editor page of the newest output of that template, one text field
// focused, 60 characters typed 150 ms apart, deleted again 100 ms apart, 2 s wait. RSS is the sum
// over the `--type=renderer` processes whose command line names that profile directory.
// Target: under 60 MB growth per template after the 120 edits.
import { db, schema } from "@mokusocial/database";
import { contentEngine } from "@mokusocial/content-engine";
import { and, desc, eq, inArray, like } from "drizzle-orm";
import { createRequire } from "node:module";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { createSessionToken } from "../src/lib/server/auth";
import { isDisposableDatabase, databaseName } from "../../../tests/helpers/db-guard";

const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = (process.env.MEM_URL || "http://127.0.0.1:3180").replace(/\/$/, "");
const WORKSPACE = process.env.MEM_WORKSPACE || "ws_mokultur";
const SEED_PREFIX = "Memtest ";
const MB = 1024;

if (!isDisposableDatabase()) {
  console.error(`[memory] DATABASE_URL names "${databaseName()}"; use the preview database (.env.preview).`);
  process.exit(1);
}
if (/:300[56]\b/.test(BASE)) {
  console.error("[memory] refusing to run against 3005/3006; serve the build on its own port.");
  process.exit(1);
}

/** Template, the text field to type into, and a label. */
/** `frames`: the preview iframes (default the reels/music stage's); `opaque`: sandboxed without same origin. */
const TEMPLATES: Array<{ id: string; label: string; field: string; inline?: boolean; frames?: string; opaque?: boolean; outputType?: string }> = [
  { id: "tmpl_mokultur_music_lyrics", label: "Music", field: "#music-song-title" },
  { id: "tmpl_mokultur_highlight", label: "Highlight", field: 'textarea[aria-labelledby="hl-headline-heading"]' },
  { id: "tmpl_mokultur_reels_card", label: "Reels Card", field: 'textarea[aria-labelledby="reels-headline-heading"]' },
  { id: "tmpl_music_now_playing", label: "Now Playing", field: "#music-song-title" },
  { id: "tmpl_reels_quote", label: "Quote", field: "#rq-quote-text" },
  { id: "tmpl_reels_compare", label: "Compare", field: 'textarea[aria-labelledby="rc-headline-heading"]' },
  { id: "tmpl_reels_facts", label: "Facts", field: "#rf-fact-0-title" },
  // Reference: inline DOM, no iframe.
  { id: "tmpl_mokultur_white_reels", label: "Classic White", field: 'textarea[aria-labelledby="reels-headline-heading"]', inline: true },
  // Image designs (EditorialPreview: sandboxed srcdoc frames with scripts), the newest carousel output.
  { id: "carousel", label: "Carousel", field: "#slide-field-2", frames: ".carousel-preview iframe", opaque: true, outputType: "carousel" },
];
const SEEDED = ["tmpl_music_now_playing", "tmpl_reels_quote", "tmpl_reels_compare", "tmpl_reels_facts"];

async function seed() {
  // A content with a source video in the workspace (the newest one), shared by the seeded outputs.
  const [video] = await db.select({ id: schema.mediaAssets.id, contentId: schema.mediaAssets.contentId }).from(schema.mediaAssets)
    .innerJoin(schema.contents, eq(schema.contents.id, schema.mediaAssets.contentId))
    .where(and(eq(schema.contents.workspaceId, WORKSPACE), eq(schema.mediaAssets.role, "source"), eq(schema.mediaAssets.type, "video")))
    .orderBy(desc(schema.mediaAssets.createdAt)).limit(1);
  if (!video) throw new Error("No source video in the workspace to seed with.");
  for (const templateId of SEEDED) {
    const existing = await db.select({ id: schema.contentOutputs.id }).from(schema.contentOutputs)
      .where(and(eq(schema.contentOutputs.templateId, templateId), like(schema.contentOutputs.name, `${SEED_PREFIX}%`))).limit(1);
    if (existing.length) { console.log(`[memory] ${templateId}: ${existing[0].id} (exists)`); continue; }
    const [{ defaultConfig }] = await db.select({ defaultConfig: schema.workspaceTemplates.defaultConfig }).from(schema.workspaceTemplates)
      .where(and(eq(schema.workspaceTemplates.workspaceId, WORKSPACE), eq(schema.workspaceTemplates.templateId, templateId)));
    const output = await contentEngine.createOutput({
      contentId: video.contentId, workspaceId: WORKSPACE, type: "video" as any, name: `${SEED_PREFIX}${templateId}`, templateId,
      config: { ...(defaultConfig as Record<string, unknown> || {}), mediaAssetId: video.id, ...(templateId === "tmpl_reels_compare" ? { secondaryAssetId: video.id } : {}), songTitle: "Memtest", songArtist: "Mokusocial" },
    });
    console.log(`[memory] ${templateId}: ${output.id} (created on ${video.contentId})`);
  }
}

async function cleanup() {
  const rows = await db.select({ id: schema.contentOutputs.id }).from(schema.contentOutputs).where(like(schema.contentOutputs.name, `${SEED_PREFIX}%`));
  if (rows.length) await db.delete(schema.contentOutputs).where(inArray(schema.contentOutputs.id, rows.map((row) => row.id)));
  console.log(`[memory] removed ${rows.length} seeded output(s)`);
}

/** Sum of RSS (KB) of the renderer processes started for this profile directory. */
async function rendererRss(profile: string): Promise<number> {
  const out = await new Response(Bun.spawn(["ps", "-eo", "rss=,args="], { stdout: "pipe" }).stdout).text();
  const lines = out.split("\n").filter((line) => line.includes("--type=renderer") && line.includes(profile));
  // MEM_DEBUG=1: each renderer process (sandboxed editorial frames may run in their own).
  if (process.env.MEM_DEBUG) console.log("[memory]   renderers:", lines.map((line) => `${Math.round(Number(line.trim().split(/\s+/)[0]) / MB)} MB`).join(", "));
  return lines.reduce((sum, line) => sum + Number(line.trim().split(/\s+/)[0] || 0), 0);
}

async function measure(template: (typeof TEMPLATES)[number], output: { id: string; contentId: string }, cookie: Array<{ name: string; value: string }>) {
  const profile = await mkdtemp(resolve(tmpdir(), "mokusocial-memtest-"));
  const context = await chromium.launchPersistentContext(profile, {
    headless: true, viewport: { width: 1440, height: 1000 }, args: ["--no-sandbox"],
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
  });
  try {
    await context.addCookies(cookie.map((c) => ({ ...c, url: BASE })));
    let blocked = 0;
    await context.route("**/*", (route: any) => {
      if (route.request().method() === "GET" || route.request().method() === "HEAD") return route.continue();
      blocked += 1;
      return route.abort();
    });
    const page = context.pages()[0] || await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error: Error) => errors.push(error.message));
    await page.goto(`${BASE}/content/${output.contentId}?output=${output.id}`, { waitUntil: "load" });
    // MEM_FIELD types into another field instead (to tell the preview's share from the editor's).
    const field = page.locator(process.env.MEM_FIELD || template.field).first();
    if (!(await field.isVisible().catch(() => false))) {
      for (const name of ["Teks", "Edit"]) {
        const tab = page.getByRole("tab", { name, exact: true });
        if (await tab.count()) { await tab.first().click(); if (await field.isVisible().catch(() => false)) break; }
      }
    }
    await field.waitFor({ state: "visible", timeout: 20000 });
    // The preview iframes have their documents and fonts.
    const selector = template.frames || ".canva-preview-canvas iframe";
    if (!template.inline) await page.waitForFunction(({ selector, opaque }) => {
      const frames = Array.from(document.querySelectorAll<HTMLIFrameElement>(selector));
      return frames.length > 0 && (opaque || frames.every((frame) => (frame.contentDocument?.body?.childElementCount || 0) > 0));
    }, { selector, opaque: Boolean(template.opaque) }, { timeout: 20000 });
    const frames = await page.evaluate((selector) => document.querySelectorAll(selector).length, selector);
    const cdp = await context.newCDPSession(page);
    const gc = async () => { await cdp.send("HeapProfiler.collectGarbage"); await page.waitForTimeout(500); await cdp.send("HeapProfiler.collectGarbage"); await page.waitForTimeout(1000); };
    await page.waitForTimeout(3000);
    await gc();
    const before = await rendererRss(profile);
    const heapBefore = (await cdp.send("Runtime.getHeapUsage")).usedSize;
    const domBefore = await cdp.send("Memory.getDOMCounters");

    // Count the preview frames' reloads and in-place updates while typing.
    await page.evaluate((selector) => {
      const w = window as any;
      w.__memtest = { reloads: 0, updates: 0 };
      for (const frame of Array.from(document.querySelectorAll<HTMLIFrameElement>(selector))) {
        frame.addEventListener("load", () => { w.__memtest.reloads += 1; });
        const body = frame.contentDocument?.body;
        if (body) new MutationObserver(() => { w.__memtest.updates += 1; }).observe(body, { subtree: true, childList: true, attributes: true, characterData: true });
      }
    }, selector);
    await field.click();
    await page.keyboard.press("End");
    const text = "Lorem ipsum dolor sit amet consectetur adipiscing elit sed do";
    for (const ch of text.slice(0, 60)) { await page.keyboard.type(ch); await page.waitForTimeout(150); }
    for (let i = 0; i < 60; i++) { await page.keyboard.press("Backspace"); await page.waitForTimeout(100); }
    await page.waitForTimeout(2000);
    const after = await rendererRss(profile);
    if (process.env.MEM_DEBUG) for (const frame of page.frames().slice(1)) {
      console.log("[memory]   frame:", await frame.evaluate(() => JSON.stringify({ elements: document.querySelectorAll("*").length, images: Array.from(document.images).map((img) => img.src.slice(0, 80)), scripts: document.scripts.length, data: { ...document.body.dataset }, design: document.body.getAttribute("data-design") || document.querySelector("[data-design]")?.getAttribute("data-design") })).catch((error: Error) => error.message));
    }
    const domAfter = await cdp.send("Memory.getDOMCounters");
    const frameEvents = await page.evaluate(() => (window as any).__memtest);
    const heapEdited = await cdp.send("Runtime.getHeapUsage");
    await gc();
    const afterGc = await rendererRss(profile);
    const heapAfter = (await cdp.send("Runtime.getHeapUsage")).usedSize;
    return { template: template.label, templateId: template.id, output: output.id, frames, before: Math.round(before / MB), after: Math.round(after / MB), afterGc: Math.round(afterGc / MB),
      growth: Math.round((after - before) / MB), growthAfterGc: Math.round((afterGc - before) / MB), heapBefore: Math.round(heapBefore / 1048576), heapAfter: Math.round(heapAfter / 1048576), heapEdited: `${Math.round(heapEdited.usedSize / 1048576)}/${Math.round(heapEdited.totalSize / 1048576)}`,
      reloads: frameEvents.reloads, updates: frameEvents.updates, documents: `${domBefore.documents} → ${domAfter.documents}`, nodes: `${domBefore.nodes} → ${domAfter.nodes}`, blocked, errors };
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
}

const args = process.argv.slice(2);
if (args[0] === "seed") { await seed(); process.exit(0); }
if (args[0] === "cleanup") { await cleanup(); process.exit(0); }
const jsonAt = args.indexOf("--json");
const jsonPath = jsonAt >= 0 ? args[jsonAt + 1] : "";
const only = args.filter((arg, i) => !arg.startsWith("--") && (jsonAt < 0 || i !== jsonAt + 1));

const [admin] = await db.select().from(schema.users).where(eq(schema.users.role, "admin")).limit(1);
if (!admin) throw new Error("No admin user to sign the session with.");
const token = createSessionToken({ id: admin.id, username: admin.username || admin.email.split("@")[0], name: admin.name, email: admin.email, role: admin.role, sessionVersion: admin.sessionVersion }, 0.05);
const cookies = [{ name: "mokusocial_session", value: token }, { name: "mokusocial_workspace", value: WORKSPACE }];

const results: any[] = [];
for (const template of TEMPLATES.filter((t) => !only.length || only.includes(t.id) || only.includes(t.label))) {
  const [output] = await db.select({ id: schema.contentOutputs.id, contentId: schema.contentOutputs.contentId }).from(schema.contentOutputs)
    .innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
    .where(and(eq(schema.contents.workspaceId, WORKSPACE), template.outputType ? eq(schema.contentOutputs.type, template.outputType) : eq(schema.contentOutputs.templateId, template.id)))
    .orderBy(desc(schema.contentOutputs.updatedAt)).limit(1);
  if (!output) { console.log(`[memory] ${template.label}: no output (run "seed" first)`); continue; }
  try {
    const result = await measure(template, output, cookies);
    results.push(result);
    console.log(`[memory] ${result.template.padEnd(12)} frames ${result.frames}  RSS ${result.before} → ${result.after} MB (+${result.growth}; after GC ${result.afterGc}, +${result.growthAfterGc})  heap ${result.heapBefore} → ${result.heapAfter} MB (used/total at measure ${result.heapEdited})  frame reloads ${result.reloads}, update batches ${result.updates}, documents ${result.documents}, nodes ${result.nodes}${result.errors.length ? `  errors: ${result.errors.join(" | ")}` : ""}`);
  } catch (error) {
    console.log(`[memory] ${template.label}: FAILED ${error instanceof Error ? error.message : String(error)}`);
    results.push({ template: template.label, templateId: template.id, failed: String(error) });
  }
}
if (jsonPath) await writeFile(jsonPath, JSON.stringify(results, null, 2));
const over = results.filter((r) => r.failed || r.growth >= 60);
console.log(over.length ? `[memory] over the 60 MB target or failed: ${over.map((r) => r.template).join(", ")}` : "[memory] every template under 60 MB growth");
process.exit(over.length ? 1 : 0);
