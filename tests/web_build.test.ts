import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { buildLimits, limitedCommand, nodeOptions } from "../apps/web/scripts/build";
import { collectOnly } from "../apps/web/scripts/release-adapter.mjs";

// `bun run build` must never take the server down: 22 Dec 2026 the bundler's last step ran in the
// process that still held the whole build, filled memory and swap, and the machine hung for an hour.
const WEB = resolve(import.meta.dir, "../apps/web");
const roots: string[] = [];
afterAll(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));
const meminfo = (availableMb: number, swapFreeMb: number) => `MemTotal:        3747000 kB\nMemFree:          138000 kB\nMemAvailable:    ${availableMb * 1024} kB\nSwapTotal:       2035000 kB\nSwapFree:        ${swapFreeMb * 1024} kB\n`;

describe("the build's memory limit", () => {
  test("leaves memory and swap for everything else on the machine", () => {
    const limits = buildLimits(meminfo(2000, 1900))!;
    expect(limits.memoryMb).toBeLessThanOrEqual(2000 - 300);
    expect(limits.swapMb).toBeLessThanOrEqual(1900 * 0.8);
    expect(limits.swapMb).toBeGreaterThan(0);
  });
  test("a machine without swap gets no swap allowance", () => expect(buildLimits(meminfo(6000, 0))!.swapMb).toBe(0));
  test("never asks for a uselessly small box", () => expect(buildLimits(meminfo(400, 100))!.memoryMb).toBeGreaterThanOrEqual(1024));
  test("no limit where the memory cannot be read (macOS, Windows)", () => expect(buildLimits("")).toBeNull());

  test("the command runs in a scope with a hard limit, low priority and an end time", () => {
    const command = limitedCommand(["vite", "build"], { memoryMb: 1700, swapMb: 1300 }, ["--user"]);
    expect(command[0]).toBe("systemd-run");
    expect(command).toContain("--user");
    expect(command).toContain("--scope");
    expect(command).toContain("MemoryMax=1700M");
    expect(command).toContain("MemorySwapMax=1300M");
    expect(command.some((part) => /^RuntimeMaxSec=\d+$/.test(part))).toBe(true);
    expect(command.slice(command.indexOf("--"))).toEqual(["--", "vite", "build"]);
  });

  test("the heap is set for the build; other Node options stay", () => {
    expect(nodeOptions(undefined, 2048)).toBe("--max-old-space-size=2048");
    expect(nodeOptions("--trace-warnings --max-old-space-size=2560", 2048)).toBe("--trace-warnings --max-old-space-size=2048");
  });
});

describe("the server is bundled in a process of its own", () => {
  /** A small finished SvelteKit output, and the public builder calls an adapter makes on it. */
  function site() {
    const root = mkdtempSync(join(tmpdir(), "ngomten-build-"));
    roots.push(root);
    const kit = join(root, ".svelte-kit"), server = join(kit, "output/server"), client = join(kit, "output/client");
    mkdirSync(server, { recursive: true });
    mkdirSync(join(client, "_app"), { recursive: true });
    writeFileSync(join(root, "package.json"), JSON.stringify({ name: "site", type: "module", dependencies: {} }));
    symlinkSync(join(WEB, "node_modules"), join(root, "node_modules"));
    writeFileSync(join(server, "index.js"), `export class Server { constructor(manifest) { this.manifest = manifest; } async init() {} async respond() { return new Response("hello from the bundle"); } }\n`);
    writeFileSync(join(server, "manifest.js"), `export const manifest = { appPath: "_app", assets: new Set(), mimeTypes: {}, _: {} };\n`);
    writeFileSync(join(client, "_app/app.js"), "console.log('client');\n");
    const calls: string[] = [];
    const builder = {
      log: Object.assign(() => {}, { minor() {}, info() {}, warn() {}, success() {}, error() {} }),
      config: { kit: { paths: { base: "" } } },
      prerendered: { paths: ["/tentang"] },
      hasServerInstrumentationFile: () => false,
      getBuildDirectory: (name: string) => join(kit, name),
      getServerDirectory: () => server,
      rimraf: (dir: string) => rmSync(dir, { recursive: true, force: true }),
      mkdirp: (dir: string) => { mkdirSync(dir, { recursive: true }); },
      writeClient: (dest: string) => { calls.push("client"); cpSync(client, dest, { recursive: true }); return []; },
      writePrerendered: () => { calls.push("prerendered"); return []; },
      compress: async (dir: string) => { calls.push("compress"); if (existsSync(join(dir, "_app/app.js"))) writeFileSync(join(dir, "_app/app.js.gz"), "gz"); },
    };
    return { root, builder, calls, out: join(root, "keluar") };
  }

  test("the first process only collects files; the second one writes the same kind of release as adapter-node", async () => {
    const { root, builder, calls, out } = site();
    await collectOnly().adapt(builder as any);
    expect(calls.sort()).toEqual(["client", "compress", "compress", "prerendered"]);
    expect(existsSync(out)).toBe(false);

    const run = spawnSync("node", [join(WEB, "scripts/release-adapter.mjs")], { cwd: root, encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "", NGOMTEN_BUILD_DIR: "keluar" } });
    expect([run.status, run.stderr]).toEqual([0, ""]);
    for (const file of ["index.js", "handler.js", "env.js", "shims.js", "client/_app/app.js", "client/_app/app.js.gz"]) expect([file, existsSync(join(out, file))]).toEqual([file, true]);
    const js = [...new Bun.Glob("**/*.js").scanSync({ cwd: out })].map((file) => readFileSync(join(out, file), "utf8")).join("\n");
    expect(js).toContain("hello from the bundle");
    expect(js).toContain("/tentang");
    // What was collected is not left behind for a later build to pick up.
    expect(existsSync(join(root, ".svelte-kit/release"))).toBe(false);
  });

  test("without a collected build the second process says so and touches nothing", () => {
    const { root, out } = site();
    mkdirSync(out);
    writeFileSync(join(out, "index.js"), "the running release");
    const run = spawnSync("node", [join(WEB, "scripts/release-adapter.mjs")], { cwd: root, encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "", NGOMTEN_BUILD_DIR: "keluar" } });
    expect(run.status).not.toBe(0);
    expect(readFileSync(join(out, "index.js"), "utf8")).toBe("the running release");
  });

  test("`bun run build` is the safe one", () => {
    expect(JSON.parse(readFileSync(join(WEB, "package.json"), "utf8")).scripts.build).toBe("bun scripts/build.ts");
  });
});
