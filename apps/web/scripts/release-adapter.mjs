/**
 * adapter-node in two processes. `vite build` calls the adapter while it still holds the whole build
 * (over 2 GB); bundling the server on top of that filled a 4 GB server until it hung (22 Dec 2026).
 *
 * 1. collectOnly(), the adapter svelte.config.js uses under scripts/build.ts: copies and compresses
 *    the browser files with SvelteKit's own builder, notes what adapter-node will ask for, and ends.
 * 2. This file run by itself, in a new process: the real adapter-node over that finished output.
 *
 * Only the public adapter interface is used; a method adapter-node starts asking for in a later
 * version stops the build with its name instead of writing half a release.
 */
import adapterNode from "@sveltejs/adapter-node";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Where step 1 leaves its files for step 2 (inside SvelteKit's output folder). */
const COLLECTED = "release";

export const releaseDir = () => process.env.NGOMTEN_BUILD_DIR || "build";

/** Step 1: an adapter that only collects. Same name and features as adapter-node, so SvelteKit checks the same things. */
export function collectOnly() {
  return {
    ...adapterNode(),
    /** @param {import("@sveltejs/kit").Builder} builder */
    async adapt(builder) {
      if (builder.hasServerInstrumentationFile?.()) throw new Error("scripts/release-adapter.mjs does not handle instrumentation.server yet: run `bunx vite build` or add it there.");
      const dir = builder.getBuildDirectory(COLLECTED), base = builder.config.kit.paths.base;
      builder.rimraf(dir);
      builder.mkdirp(dir);
      builder.writeClient(`${dir}/client${base}`);
      builder.writePrerendered(`${dir}/prerendered${base}`);
      await Promise.all([builder.compress(`${dir}/client`), builder.compress(`${dir}/prerendered`)]);
      writeFileSync(`${dir}/release.json`, JSON.stringify({ base, prerendered: builder.prerendered.paths, server: builder.getServerDirectory(), bundle: builder.getBuildDirectory("adapter-node") }));
    },
  };
}

/** Step 2: adapter-node itself, over what step 1 collected in `root`/.svelte-kit. */
export async function bundleServer(root = process.cwd(), out = releaseDir()) {
  const dir = resolve(root, ".svelte-kit", COLLECTED), notes = join(dir, "release.json");
  if (!existsSync(notes)) throw new Error("Belum ada hasil build untuk dibungkus: jalankan `bun run build`.");
  const { base, prerendered, server, bundle } = JSON.parse(readFileSync(notes, "utf8"));
  const place = (from) => (dest) => { if (existsSync(from)) cpSync(from, dest, { recursive: true }); return []; };
  const say = (message) => console.log(message);
  const builder = {
    log: Object.assign(say, { minor: say, info: say, success: say, warn: say, error: say }),
    config: { kit: { paths: { base } } },
    prerendered: { paths: prerendered },
    hasServerInstrumentationFile: () => false,
    getBuildDirectory: () => bundle,
    getServerDirectory: () => server,
    rimraf: (path) => rmSync(path, { recursive: true, force: true }),
    mkdirp: (path) => { mkdirSync(path, { recursive: true }); },
    copy: (from, to) => { cpSync(from, to, { recursive: true }); return []; },
    writeClient: place(`${dir}/client${base}`),
    writePrerendered: place(`${dir}/prerendered${base}`),
    compress: async () => {}, // done in step 1
  };
  const strict = new Proxy(builder, {
    get(target, key) {
      if (key in target || typeof key === "symbol") return target[key];
      throw new Error(`adapter-node asks for builder.${key}, which scripts/release-adapter.mjs does not have yet.`);
    },
  });
  await adapterNode({ out }).adapt(strict);
  rmSync(dir, { recursive: true, force: true });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  bundleServer().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
}
