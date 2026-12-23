import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

/**
 * What a page makes the browser download. The template engine's index is the largest script in the
 * app (all designs); the layout is part of every page, so an import of the index there, however
 * small the name it wants, sends it to pages that draw no template. Such code imports the engine's
 * own file instead ("@ngomten/template-engine/src/brand").
 */
const SRC = resolve("apps/web/src"), ENGINE = "@ngomten/template-engine";
const IMPORT = /^\s*(?:import|export)\s+(?!type\b)([^;'"]*?)\s*(?:from\s*)?["']([^"']+)["']/gm;

function file(from: string, spec: string): string | null {
  const deep = /^@ngomten\/([\w-]+)(?:\/(.+))?$/.exec(spec);
  const base = spec.startsWith("$lib") ? join(SRC, "lib", spec.slice(4)) : spec.startsWith(".") ? resolve(dirname(from), spec)
    : deep ? resolve(existsSync(resolve("packages", deep[1])) ? "packages" : "apps", deep[1], deep[2] || "src/index.ts") : null;
  if (!base) return null;
  return [base, `${base}.ts`, `${base}.svelte`, base.replace(/\.js$/, ".ts"), join(base, "index.ts")].find((path) => existsSync(path) && statSync(path).isFile()) ?? null;
}
/** The ways from a page to the engine's index, as file > file, through imports that stay in the bundle. */
function waysToEngine(page: string): string[] {
  const seen = new Set<string>(), found: string[] = [];
  const visit = (path: string, trail: string[]) => {
    if (seen.has(path)) return;
    seen.add(path);
    for (const [, names, spec] of readFileSync(path, "utf8").matchAll(IMPORT)) {
      const onlyTypes = /^\{[^}]*\}$/.test(names) && names.slice(1, -1).split(",").every((name) => !name.trim() || name.trim().startsWith("type "));
      if (onlyTypes) continue;
      if (spec === ENGINE) found.push([...trail, relative(SRC, path)].join(" > "));
      else { const next = file(path, spec); if (next) visit(next, [...trail, relative(SRC, path)]); }
    }
  };
  visit(join(SRC, "routes", page), []);
  return found;
}

describe("pages that draw no template do not download the template engine", () => {
  for (const page of ["+layout.svelte", "dashboard/+page.svelte", "content/+page.svelte", "publishing/+page.svelte", "jobs/+page.svelte", "assets/+page.svelte", "settings/+page.svelte", "login/+page.svelte"]) {
    test(page, () => expect(waysToEngine(page)).toEqual([]));
  }
  test("the walk sees the engine where it is used", () => expect(waysToEngine("templates/+page.svelte").length).toBeGreaterThan(0));
});
