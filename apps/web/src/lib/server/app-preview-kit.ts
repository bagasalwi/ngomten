import { createHash } from "node:crypto";
import path from "node:path";

/**
 * The Android app's preview kit (src/lib/app-preview/kit.ts) bundled for the browser with Bun on
 * first use and kept in memory: the template engine as the server has it now, so the phone's
 * preview matches the render without an app release. `version` is the bundle's hash.
 */
let cached: Promise<{ code: string; version: string }> | null = null;

declare const Bun: {
  build(options: { entrypoints: string[]; target: string; format: string; minify: boolean }): Promise<{ success: boolean; logs: unknown[]; outputs: Array<{ text(): Promise<string> }> }>;
};

function entryPath(): string {
  // The web service runs from the repository root; `bun run dev` from apps/web.
  const fromRoot = path.resolve(process.cwd(), "apps/web/src/lib/app-preview/kit-entry.ts");
  return process.cwd().endsWith(`${path.sep}apps${path.sep}web`) ? path.resolve(process.cwd(), "src/lib/app-preview/kit-entry.ts") : fromRoot;
}

export function previewKit(): Promise<{ code: string; version: string }> {
  cached ??= (async () => {
    if (typeof Bun === "undefined") throw new Error("Preview kit needs the Bun runtime.");
    const result = await Bun.build({ entrypoints: [entryPath()], target: "browser", format: "iife", minify: true });
    if (!result.success || !result.outputs[0]) throw new Error(`Preview kit did not build: ${JSON.stringify(result.logs).slice(0, 500)}`);
    const code = await result.outputs[0].text();
    return { code, version: createHash("sha256").update(code).digest("hex").slice(0, 16) };
  })().catch((error) => {
    cached = null;
    throw error;
  });
  return cached;
}
