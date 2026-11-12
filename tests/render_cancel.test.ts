import { describe, expect, test } from "bun:test";
import { RenderCancelledError, runRenderProcess } from "../apps/video-renderer/src/process";
import { watchRenderCancel } from "../apps/video-renderer/src/render-cancel";

describe("stopping a render process", () => {
  test("an aborted signal ends the process at once with RenderCancelledError", async () => {
    const stop = new AbortController();
    const started = Date.now();
    const run = runRenderProcess("sleep", ["30"], { signal: stop.signal });
    setTimeout(() => stop.abort(), 150);
    await expect(run).rejects.toBeInstanceOf(RenderCancelledError);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  test("a signal that is already aborted never starts the process", async () => {
    const stop = new AbortController();
    stop.abort();
    await expect(runRenderProcess("sleep", ["30"], { signal: stop.signal })).rejects.toBeInstanceOf(RenderCancelledError);
  });

  test("without an abort the process runs to its end", async () => {
    const stop = new AbortController();
    expect((await runRenderProcess("echo", ["selesai"], { signal: stop.signal })).trim()).toBe("selesai");
  });
});

describe("watching a render for a cancel request", () => {
  const tick = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  test("aborts once the render's row says cancelled", async () => {
    let status = "rendering";
    const watch = watchRenderCancel("rnd_1", { read: async () => status, intervalMs: 20 });
    await tick(60);
    expect(watch.signal.aborted).toBe(false);
    status = "cancelled";
    await tick(80);
    expect(watch.signal.aborted).toBe(true);
    expect(await watch.cancelled()).toBe(true);
    watch.stop();
  });

  test("cancelled() asks the row itself, so a request made between two looks is seen", async () => {
    let status = "rendering";
    const watch = watchRenderCancel("rnd_2", { read: async () => status, intervalMs: 60_000 });
    status = "cancelled";
    expect(await watch.cancelled()).toBe(true);
    expect(watch.signal.aborted).toBe(true);
    watch.stop();
  });

  test("a row that cannot be read is not a cancel", async () => {
    const watch = watchRenderCancel("rnd_3", { read: async () => { throw new Error("database away"); }, intervalMs: 20 });
    await tick(70);
    expect(watch.signal.aborted).toBe(false);
    expect(await watch.cancelled()).toBe(false);
    watch.stop();
  });

  test("stop() ends the watching", async () => {
    let reads = 0;
    const watch = watchRenderCancel("rnd_4", { read: async () => { reads += 1; return "rendering"; }, intervalMs: 20 });
    await tick(70);
    watch.stop();
    const seen = reads;
    await tick(80);
    expect(reads).toBe(seen);
  });
});
