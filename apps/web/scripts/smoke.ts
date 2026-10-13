// Server-render smoke test: every main route, the newest content pages, and one editor page per
// output template, all requested from a running server. Catches SSR crashes (e.g. browser-only
// APIs in a component lifecycle) that client-side browser tests cannot see.
//
//   bun --env-file=../../.env.preview scripts/smoke.ts                 # preview (default 127.0.0.1:3006)
//   SMOKE_URL=https://mokusocial.mokultur.com bun --env-file=../../.env scripts/smoke.ts
//
// Read-only: it only issues GET requests. Exits 1 when any page is not HTTP 200.
// Signs in as an App Admin and walks every workspace (cookie mokusocial_workspace), so each
// workspace's content pages are requested inside that workspace. The per-template editor pages
// are requested twice: in the full editor (the admin default) and in easy mode ("Mode mudah",
// cookie mokusocial_editor_mode), and /content/new in both modes too.
import { db, schema } from "@mokusocial/database";
import { asc, desc, eq } from "drizzle-orm";
import { createSessionToken } from "../src/lib/server/auth";

const BASE = (process.env.SMOKE_URL || "http://127.0.0.1:3006").replace(/\/$/, "");
const CONTENT_PAGES = Number(process.env.SMOKE_CONTENT_PAGES || 25);
const ROUTES = ["/dashboard", "/content", "/content/new", "/content/new?mode=template", "/content/new?mode=easy", "/sources", "/templates",
  "/templates/brand-kits", "/brand", "/template-bank", "/caption-profiles", "/assets", "/jobs", "/publishing", "/settings", "/users", "/workspaces"];
/** Routes that intentionally redirect. */
const EXPECTED_REDIRECTS: Record<string, string> = {};

const [admin] = await db.select().from(schema.users).where(eq(schema.users.role, "admin")).limit(1);
if (!admin) throw new Error("No admin user to sign the smoke session with.");
const token = createSessionToken({
  id: admin.id, username: admin.username || admin.email.split("@")[0], name: admin.name,
  email: admin.email, role: admin.role, sessionVersion: admin.sessionVersion,
}, 0.05);

const workspaces = await db.select({ id: schema.workspaces.id, name: schema.workspaces.name }).from(schema.workspaces).orderBy(asc(schema.workspaces.createdAt));
const visits: Array<{ workspaceId: string; path: string; easy?: boolean }> = [];
const EASY_COOKIE = `mokusocial_editor_mode=${encodeURIComponent(`${admin.id}:easy`)}`;
let templatesCovered = 0;
for (const workspace of workspaces) {
  const contents = await db.select({ id: schema.contents.id }).from(schema.contents)
    .where(eq(schema.contents.workspaceId, workspace.id)).orderBy(desc(schema.contents.createdAt)).limit(CONTENT_PAGES);
  // One editor page per template in use, so every studio (reels, music, carousel, single image…) renders.
  const outputs = await db.select({ id: schema.contentOutputs.id, contentId: schema.contentOutputs.contentId, templateId: schema.contentOutputs.templateId })
    .from(schema.contentOutputs).innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
    .where(eq(schema.contents.workspaceId, workspace.id)).orderBy(desc(schema.contentOutputs.updatedAt)).limit(500);
  const perTemplate = new Map<string, { id: string; contentId: string }>();
  for (const output of outputs) if (!perTemplate.has(output.templateId || "none")) perTemplate.set(output.templateId || "none", output);
  templatesCovered += perTemplate.size;
  for (const path of [
    ...ROUTES,
    ...contents.map(({ id }) => `/content/${id}`),
    ...[...perTemplate.values()].map(({ id, contentId }) => `/content/${contentId}?output=${id}`),
  ]) visits.push({ workspaceId: workspace.id, path });
  // Easy mode: the same editor pages through the easy review, and the easy creation flow.
  for (const path of ["/content/new", ...[...perTemplate.values()].map(({ id, contentId }) => `/content/${contentId}?output=${id}`)]) {
    visits.push({ workspaceId: workspace.id, path, easy: true });
  }
}
const paths = visits.map((visit) => visit.path);

const failures: string[] = [];
let easyPages = 0;
for (const { workspaceId, path, easy } of visits) {
  try {
    const response = await fetch(BASE + path, { headers: { cookie: `mokusocial_session=${token}; mokusocial_workspace=${workspaceId}${easy ? `; ${EASY_COOKIE}` : ""}` }, redirect: "manual" });
    if (easy && response.status === 200) {
      // The easy view must really be the one rendered (editor page or creation form marker).
      const html = await response.text();
      if (!/data-editor-mode="easy"|aria-label="Buat konten, mode mudah"/.test(html)) failures.push(`easy view missing ${path} [${workspaceId}]`);
      else easyPages += 1;
      continue;
    }
    const redirectTo = EXPECTED_REDIRECTS[path];
    if (redirectTo) {
      if (response.status < 300 || response.status >= 400 || new URL(response.headers.get("location") || "", BASE).pathname !== redirectTo) failures.push(`${response.status} ${path} (expected redirect to ${redirectTo})`);
    } else if (response.status !== 200) failures.push(`${response.status} ${path}${easy ? " (easy)" : ""} [${workspaceId}]`);
  } catch (error) {
    failures.push(`ERR ${path}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

console.log(`[smoke] ${BASE}: ${paths.length - failures.length}/${paths.length} pages OK across ${workspaces.length} workspace(s) (${templatesCovered} template editors covered, ${easyPages} in easy mode)`);
if (failures.length) {
  console.error(`[smoke] FAILED:\n  ${failures.join("\n  ")}`);
  process.exit(1);
}
process.exit(0);
