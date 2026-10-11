import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { createBrowserPool, withBrowserContext } from "../apps/image-renderer/src/browser";
import { applyFfmpegResourceLimits } from "../packages/media-processing/src/quality";
import { reelsCardFfmpegArgs } from "../apps/video-renderer/src/reels-card";
import { resolveReelsCard } from "../packages/template-engine/src";

class FakeBrowser extends EventEmitter {
  connected = true;
  closed = 0;
  isConnected() { return this.connected; }
  async close() { this.closed++; this.connected = false; this.emit("disconnected"); }
}
const pause = (ms = 25) => new Promise(resolve => setTimeout(resolve, ms));

test("concurrent leases share launch and idle close waits for the final release", async () => {
  let launches = 0;
  const pool = createBrowserPool(async () => { launches++; await pause(5); return new FakeBrowser(); }, 10);
  const [a, b] = await Promise.all([pool.acquire(), pool.acquire()]);
  expect(a.browser).toBe(b.browser);
  expect(launches).toBe(1);
  await a.release();
  await a.release(); // A duplicate release must not consume b's lease.
  await pause();
  expect(b.browser.isConnected()).toBe(true);
  await b.release();
  await pause();
  expect(b.browser.closed).toBe(1);
  const c = await pool.acquire();
  expect(c.browser).not.toBe(a.browser);
  await c.release();
  await pool.close();
});

test("a new lease cancels idle close and disconnects recover with one launch", async () => {
  const pool = createBrowserPool(async () => new FakeBrowser(), 15);
  const a = await pool.acquire();
  await a.release();
  const b = await pool.acquire();
  await pause(30);
  expect(b.browser.isConnected()).toBe(true);
  await b.browser.close();
  const [c, d] = await Promise.all([pool.acquire(), pool.acquire()]);
  expect(c.browser).not.toBe(b.browser);
  expect(d.browser).toBe(c.browser);
  await b.release(); await c.release(); await d.release();
  await pool.close();
});

test("shutdown rejects new leases and drains active and launching leases", async () => {
  const pool = createBrowserPool(async () => { await pause(10); return new FakeBrowser(); }, 10);
  const pending = pool.acquire();
  let closed = false;
  const closing = pool.close().then(() => { closed = true; });
  const lease = await pending;
  await pause();
  expect(closed).toBe(false);
  expect(lease.browser.isConnected()).toBe(true);
  await expect(pool.acquire()).rejects.toThrow("shutting down");
  await lease.release();
  await closing;
  expect(lease.browser.closed).toBe(1);
});

test("launch failure permits retry and does not hang shutdown", async () => {
  let attempts = 0;
  const pool = createBrowserPool(async () => { if (++attempts === 1) throw new Error("launch failed"); return new FakeBrowser(); }, 10);
  await expect(pool.acquire()).rejects.toThrow("launch failed");
  const lease = await pool.acquire();
  await lease.release();
  await pool.close();
});

test("context and browser lease are released when screenshot work fails", async () => {
  let contexts = 0;
  class ContextBrowser extends FakeBrowser {
    async newContext() { contexts++; return { close: async () => { contexts--; } }; }
  }
  const pool = createBrowserPool(async () => new ContextBrowser(), 10);
  await expect(withBrowserContext(pool, {}, async () => { throw new Error("screenshot failed"); })).rejects.toThrow("screenshot failed");
  expect(contexts).toBe(0);
  await pool.close();
});

test("FFmpeg bounds each decoder, filters, and output encoder without altering quality", () => {
  const args = applyFfmpegResourceLimits(["-y", "-i", "video.mp4", "-i", "overlay.png", "-c:v", "libx264", "-crf", "20", "-preset", "medium", "out.mp4"], {});
  expect(args).toEqual(["-filter_threads", "1", "-filter_complex_threads", "1", "-y", "-threads", "2", "-i", "video.mp4", "-threads", "2", "-i", "overlay.png", "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-threads", "2", "out.mp4"]);
  const custom = applyFfmpegResourceLimits(["-i", "a", "b"], { FFMPEG_THREADS: "1", FFMPEG_FILTER_THREADS: "2" });
  expect(custom).toEqual(["-filter_threads", "2", "-filter_complex_threads", "2", "-threads", "1", "-i", "a", "-threads", "1", "b"]);
  const invalid = applyFfmpegResourceLimits(["-i", "a", "b"], { FFMPEG_THREADS: "0", FFMPEG_FILTER_THREADS: "NaN" });
  expect(invalid).toEqual(applyFfmpegResourceLimits(["-i", "a", "b"], {}));
});

test("reels-card arguments include resource limits for video and still exports", () => {
  for (const video of [true, false]) {
    const args = reelsCardFfmpegArgs("input", video, "logo", "card", "out.mp4", resolveReelsCard({}), 5, 20, "medium");
    expect(args[args.indexOf("-filter_complex_threads") + 1]).toBe(process.env.FFMPEG_FILTER_THREADS || "1");
    expect(args.at(-3)).toBe("-threads");
    expect(args[args.indexOf("-crf") + 1]).toBe("20");
    expect(args.at(-1)).toBe("out.mp4");
  }
});

test("explicit reusable browser cleanup allows a later render", async () => {
  const pool = createBrowserPool(async () => new FakeBrowser(), 10);
  const first = await pool.acquire();
  const reset = pool.reset();
  expect(first.browser.isConnected()).toBe(true);
  await first.release();
  await reset;
  expect(first.browser.isConnected()).toBe(false);
  const next = await pool.acquire();
  expect(next.browser.isConnected()).toBe(true);
  await next.release();
  await pool.close();
});
