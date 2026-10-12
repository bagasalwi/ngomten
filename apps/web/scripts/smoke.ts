// Server-render smoke test: every main route, the newest content pages, and one editor page per
// output template, all requested from a running server. Catches SSR crashes (e.g. browser-only
// APIs in a component lifecycle) that client-side browser tests cannot see.
//
//   bun --env-file=../../.env.preview scripts/smoke.ts                 # preview (default 127.0.0.1:3006)
//   SMOKE_URL=https://mokusocial.mokultur.com bun --env-file=../../.env scripts/smoke.ts
//
// Read-only: it only issues GET requests. Exits 1 when any page is not HTTP 200.
import { db, schema } from "@mokusocial/database";
import { desc, eq } from "drizzle-orm";
import { createSessionToken } from "../src/lib/server/auth";

const BASE = (process.env.SMOKE_URL || "http://127.0.0.1:3006").replace(/\/$/, "");
const CONTENT_PAGES = Number(process.env.SMOKE_CONTENT_PAGES || 25);
const ROUTES = ["/dashboard", "/content", "/content/new", "/content/new?mode=template", "/sources", "/templates",
  "/templates/brand-kits", "/caption-profiles", "/assets", "/jobs", "/publishing", "/settings", "/users"];
/** Routes that intentionally redirect (publishing is hidden from the content workflow). */
const EXPECTED_REDIRECTS: Record<string, string> = { "/publishing": "/content" };

const [admin] = await db.select().from(schema.users).where(eq(schema.users.role, "admin")).limit(1);
if (!admin) throw new Error("No admin user to sign the smoke session with.");
const token = createSessionToken({
  id: admin.id, username: admin.username || admin.email.split("@")[0], name: admin.name,
  email: admin.email, role: admin.role, sessionVersion: admin.sessionVersion,
}, 0.05);

const contents = await db.select({ id: schema.contents.id }).from(schema.contents)
  .orderBy(desc(schema.contents.createdAt)).limit(CONTENT_PAGES);
// One editor page per template in use, so every studio (reels, music, carousel, single image…) renders.
const outputs = await db.select({ id: schema.contentOutputs.id, contentId: schema.contentOutputs.contentId, templateId: schema.contentOutputs.templateId })
  .from(schema.contentOutputs).orderBy(desc(schema.contentOutputs.updatedAt)).limit(500);
const perTemplate = new Map<string, { id: string; contentId: string }>();
for (const output of outputs) if (!perTemplate.has(output.templateId || "none")) perTemplate.set(output.templateId || "none", output);

const paths = [
  ...ROUTES,
  ...contents.map(({ id }) => `/content/${id}`),
  ...[...perTemplate.values()].map(({ id, contentId }) => `/content/${contentId}?output=${id}`),
];

const failures: string[] = [];
for (const path of paths) {
  try {
    const response = await fetch(BASE + path, { headers: { cookie: `mokusocial_session=${token}` }, redirect: "manual" });
    const redirectTo = EXPECTED_REDIRECTS[path];
    if (redirectTo) {
      if (response.status < 300 || response.status >= 400 || new URL(response.headers.get("location") || "", BASE).pathname !== redirectTo) failures.push(`${response.status} ${path} (expected redirect to ${redirectTo})`);
    } else if (response.status !== 200) failures.push(`${response.status} ${path}`);
  } catch (error) {
    failures.push(`ERR ${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

console.log(`[smoke] ${BASE}: ${paths.length - failures.length}/${paths.length} pages OK (${perTemplate.size} templates covered)`);
if (failures.length) {
  console.error(`[smoke] FAILED:\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
process.exit(0);
