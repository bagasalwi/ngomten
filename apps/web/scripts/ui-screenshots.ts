// Screenshot sweep of a running preview server (see scripts/preview.sh).
// Usage: bun --env-file=../../.env scripts/ui-screenshots.ts [route,route]   (SHOTS_DIR, PREVIEW_URL override defaults)
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { db, schema } from "@mokusocial/database";
import { eq, desc } from "drizzle-orm";
import { createSessionToken } from "../src/lib/server/auth";
const S = process.env.SHOTS_DIR || "docs/validation/tabler", B = process.env.PREVIEW_URL || "http://127.0.0.1:3006";
const only = (process.argv[2] || "").split(",").filter(Boolean);
const [u] = await db.select().from(schema.users).where(eq(schema.users.role, "admin")).limit(1);
const token = createSessionToken({ id: u.id, username: u.username || u.email.split("@")[0], name: u.name, email: u.email, role: u.role, sessionVersion: u.sessionVersion }, 0.05);
const [video] = await db.select({ contentId: schema.contentOutputs.contentId }).from(schema.contentOutputs).where(eq(schema.contentOutputs.type, "video")).orderBy(desc(schema.contentOutputs.createdAt)).limit(1);
const routes: Record<string, string> = { login: "/login", dashboard: "/dashboard", content: "/content", new: "/content/new", "new-template": "/content/new?mode=template", templates: "/templates", brand: "/brand", "template-bank": "/template-bank", assets: "/assets", jobs: "/jobs", publishing: "/publishing", captions: "/caption-profiles", users: "/users", settings: "/settings", single: "/content/cnt_1791612151906_fphq", reels: video ? "/content/" + video.contentId : "/content" };
mkdirSync(S, { recursive: true });
const browser = await chromium.launch();
const errors: string[] = [];
for (const [w, h] of [[1440, 900], [375, 812]]) {
  for (const theme of ["light", "dark"]) {
    if (theme === "dark" && w === 375) continue;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await ctx.addCookies([{ name: "mokusocial_session", value: token, url: B }]);
    await ctx.addInitScript((t: string) => { try { if (window === window.top) localStorage.setItem("theme", t); } catch {} }, theme);
    const page = await ctx.newPage();
    page.on("pageerror", (e) => errors.push(`${w}/${theme} ${page.url()}: ${e.message}`));
    for (const [name, path] of Object.entries(routes)) {
      if (only.length && !only.includes(name)) continue;
      await page.goto(B + path, { waitUntil: "networkidle" }).catch(() => {});
      await page.waitForTimeout(700);
      // body too: with overflow-x hidden on <html> the page cannot scroll, but wide elements still get cut off.
      const overflow = await page.evaluate(() => {
        const W = window.innerWidth;
        // Children of a horizontal scroller (e.g. the quick-create strip) may extend past the screen on purpose.
        const inScroller = (e: Element) => { for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(n).overflowX)) return true; return false; };
        const wide = [...document.querySelectorAll("body *")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > W + 1 || b.left < -1) && !inScroller(e); })
          .filter((e, _, all) => !all.some((o) => o !== e && o.contains(e)))
          .slice(0, 3).map((e) => `${e.tagName.toLowerCase()}.${String(e.className).replace(/svelte-\w+/g, "").trim().split(/\s+/)[0]}`);
        return { px: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - W, wide };
      });
      if (overflow.px > 0 || overflow.wide.length) errors.push(`${w}/${theme} ${name}: horizontal overflow +${overflow.px}px ${overflow.wide.join(", ")}`);
      await page.screenshot({ path: `${S}/${name}-${w}-${theme}.png`, fullPage: w === 375 });
    }
    await ctx.close();
  }
}
await browser.close();
console.log(errors.length ? "ISSUES:\n" + errors.join("\n") : "no page errors, no overflow");
process.exit(0);
