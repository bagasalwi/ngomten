import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { LocalStorageProvider } from "../packages/storage/src";

// Synthetic large-file regression probe. Each mode gets a fresh process so
// peak RSS is comparable. This measures file persistence, not video encoding.
const [mode, directory] = process.argv.slice(2);
if (mode && directory) {
  const storage = new LocalStorageProvider(path.join(directory, mode));
  const source = path.join(directory, "source.mp4");
  const start = performance.now();
  if (mode === "buffered") await storage.put("output.mp4", await fs.readFile(source), "video/mp4");
  else if (mode === "file") await storage.putFile("output.mp4", source, "video/mp4");
  else throw new Error("Unknown benchmark mode");
  console.log(JSON.stringify({ mode, bytes: await storage.getSize("output.mp4"), elapsedMs: Math.round(performance.now() - start), peakRssMiB: +(process.resourceUsage().maxRSS / 1024).toFixed(1) }));
} else {
  const fixture = await fs.mkdtemp(path.join(os.tmpdir(), "mokusocial-storage-bench-"));
  try {
    const file = await fs.open(path.join(fixture, "source.mp4"), "w");
    await file.truncate(300 * 1024 * 1024);
    await file.close();
    for (const variant of ["buffered", "file"]) {
      const child = Bun.spawn([process.execPath, import.meta.path, variant, fixture], { stdout: "pipe", stderr: "inherit" });
      const output = await new Response(child.stdout).text();
      if (await child.exited !== 0) throw new Error(`Benchmark ${variant} failed`);
      console.log(output.trim());
    }
  } finally { await fs.rm(fixture, { recursive: true, force: true }); }
}
