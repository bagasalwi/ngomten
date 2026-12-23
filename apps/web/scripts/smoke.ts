// Server-render smoke test: every main route, the newest content pages, and one editor page per
// output template, all requested from a running server. Catches SSR crashes (e.g. browser-only
// APIs in a component lifecycle) that client-side browser tests cannot see.
//
//   bun --env-file=../../.env.preview scripts/smoke.ts                 # preview (default 127.0.0.1:3006)
//   SMOKE_URL=https://ngomten.example.com bun --env-file=../../.env scripts/smoke.ts
//
// Read-only: it only issues GET requests. Exits 1 when any page is not HTTP 200.
// Signs in as an App Admin and walks every workspace (cookie ngomten_workspace), so each
// workspace's content pages are requested inside that workspace, with one editor page per output
// template and /content/new in each of its start modes.
import { db, schema } from "@ngomten/database";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { createSessionToken } from "../src/lib/server/auth";

const BASE = (process.env.SMOKE_URL || "http://127.0.0.1:3006").replace(/\/$/, "");
const CONTENT_PAGES = Number(process.env.SMOKE_CONTENT_PAGES || 25);
const ROUTES = ["/dashboard", "/content", "/content?trash=1", "/content?downloaded=ready&date=7d&dateBy=rendered", "/api-tokens", "/aplikasi", "/content/new", "/content/new?mode=template", "/content/new?mode=template&imageMode=carousel", "/content/new?mode=upload", "/content/new?mode=url", "/sources", "/templates",
  "/brand", "/brand?tab=gaya", "/brand/mulai", "/members", "/templates/brand-kits", "/templates/pilih", "/templates/logo", "/template-bank", "/caption-profiles", "/assets", "/jobs", "/publishing", "/link-bio", "/settings", "/users", "/workspaces", "/status"];
/** Routes that intentionally redirect. */
const EXPECTED_REDIRECTS: Record<string, string> = { "/templates/brand-kits": "/brand?tab=gaya" };

const [admin] = await db.select().from(schema.users).where(eq(schema.users.role, "admin")).limit(1);
if (!admin) throw new Error("No admin user to sign the smoke session with.");
const token = createSessionToken({
  id: admin.id, username: admin.username || admin.email.split("@")[0], name: admin.name,
  email: admin.email, role: admin.role, sessionVersion: admin.sessionVersion,
}, 0.05);

const workspaces = await db.select({ id: schema.workspaces.id, name: schema.workspaces.name }).from(schema.workspaces).orderBy(asc(schema.workspaces.createdAt));
const visits: Array<{ workspaceId: string; path: string }> = [];
let templatesCovered = 0;
for (const workspace of workspaces) {
  const contents = await db.select({ id: schema.contents.id }).from(schema.contents)
        // Contents in Tempat sampah answer 404 on purpose: only live ones are pages to check.
    .where(and(eq(schema.contents.workspaceId, workspace.id), isNull(schema.contents.deletedAt))).orderBy(desc(schema.contents.createdAt)).limit(CONTENT_PAGES);
  // One editor page per template in use, so every studio (reels, music, carousel, single image…) renders.
  const outputs = await db.select({ id: schema.contentOutputs.id, contentId: schema.contentOutputs.contentId, templateId: schema.contentOutputs.templateId })
    .from(schema.contentOutputs).innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
    .where(and(eq(schema.contents.workspaceId, workspace.id), isNull(schema.contents.deletedAt))).orderBy(desc(schema.contentOutputs.updatedAt)).limit(500);
  const perTemplate = new Map<string, { id: string; contentId: string }>();
  for (const output of outputs) if (!perTemplate.has(output.templateId || "none")) perTemplate.set(output.templateId || "none", output);
  templatesCovered += perTemplate.size;
  for (const path of [
    ...ROUTES,
    ...contents.map(({ id }) => `/content/${id}`),
    ...[...perTemplate.values()].map(({ id, contentId }) => `/content/${contentId}?output=${id}`),
  ]) visits.push({ workspaceId: workspace.id, path });
}
const paths = visits.map((visit) => visit.path);

const failures: string[] = [];
for (const { workspaceId, path } of visits) {
  try {
    const response = await fetch(BASE + path, { headers: { cookie: `ngomten_session=${token}; ngomten_workspace=${workspaceId}` }, redirect: "manual" });
    const redirectTo = EXPECTED_REDIRECTS[path];
    if (redirectTo) {
      if (response.status < 300 || response.status >= 400 || (({ pathname, search }) => pathname + search)(new URL(response.headers.get("location") || "", BASE)) !== redirectTo) failures.push(`${response.status} ${path} (expected redirect to ${redirectTo})`);
    } else if (response.status !== 200) failures.push(`${response.status} ${path} [${workspaceId}]`);
  } catch (error) {
    failures.push(`ERR ${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

console.log(`[smoke] ${BASE}: ${paths.length - failures.length}/${paths.length} pages OK across ${workspaces.length} workspace(s) (${templatesCovered} template editors covered)`);
if (failures.length) {
  console.error(`[smoke] FAILED:\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
process.exit(0);
