import fs from "node:fs/promises";
import { chromium, type BrowserContextOptions } from "playwright";

interface BrowserResource {
  isConnected(): boolean;
  close(): Promise<void>;
  on(event: "disconnected", listener: () => void): unknown;
}

/** Leases include pending launches so shutdown and idle timers cannot interrupt a render. */
export function createBrowserPool<T extends BrowserResource>(launch: () => Promise<T>, idleMs = 60_000) {
  let browser: T | undefined;
  let launching: Promise<T> | undefined;
  let closing: Promise<void> | undefined;
  let shutdown: Promise<void> | undefined;
  let resetting: Promise<void> | undefined;
  let stopping = false;
  let active = 0;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let drained: (() => void) | undefined;

  const cancelIdle = () => { clearTimeout(idle); idle = undefined; };
  const closeCurrent = async () => {
    cancelIdle();
    if (closing) return closing;
    const current = browser;
    browser = undefined;
    if (!current) return;
    closing = current.close().finally(() => { closing = undefined; });
    return closing;
  };
  const release = async () => {
    active--;
    if (active !== 0) return;
    if (stopping || resetting) { drained?.(); return; }
    idle = setTimeout(() => {
      // Clearing the cached browser happens before the close await, preventing new leases on it.
      if (!active) void closeCurrent().catch(error => console.warn("Chromium idle close failed", error));
    }, idleMs);
    idle.unref?.();
  };

  return {
    async acquire() {
      if (resetting) await resetting;
      if (stopping) throw new Error("Renderer browser is shutting down");
      active++;
      cancelIdle();
      try {
        if (closing) await closing;
        if (!browser?.isConnected()) {
          if (!launching) {
            launching = launch().then(launched => {
              browser = launched;
              launched.on("disconnected", () => { if (browser === launched) browser = undefined; });
              return launched;
            }).finally(() => { launching = undefined; });
          }
          await launching;
        }
        if (!browser?.isConnected()) throw new Error("Renderer browser disconnected during launch");
        let released = false;
        return { browser, release: async () => { if (!released) { released = true; await release(); } } };
      } catch (error) {
        await release();
        throw error;
      }
    },
    reset(): Promise<void> {
      if (stopping) return shutdown!;
      if (!resetting) {
        cancelIdle();
        resetting = (async () => {
          if (active) await new Promise<void>(resolve => { drained = resolve; });
          await closeCurrent();
        })().finally(() => { resetting = undefined; });
      }
      return resetting;
    },
    close(): Promise<void> {
      if (!shutdown) {
        stopping = true;
        cancelIdle();
        shutdown = (async () => {
          if (resetting) await resetting;
          if (active) await new Promise<void>(resolve => { drained = resolve; });
          await closeCurrent();
        })();
      }
      return shutdown;
    },
  };
}

/** Close the context (and all its pages) before returning its browser lease. */
export async function withBrowserContext<
  C extends { close(): Promise<void> },
  B extends BrowserResource & { newContext(options: BrowserContextOptions): Promise<C> },
  R,
>(pool: { acquire(): Promise<{ browser: B; release(): Promise<void> }> }, options: BrowserContextOptions, work: (context: C) => Promise<R>): Promise<R> {
  const lease = await pool.acquire();
  let context: C | undefined;
  try {
    context = await lease.browser.newContext(options);
    return await work(context);
  } finally {
    try { await context?.close(); } finally { await lease.release(); }
  }
}

/** Browsers a distribution installs, tried in this order after CHROME_PATH. */
export const SYSTEM_CHROME_PATHS = ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium"];

/**
 * CHROME_PATH, else an installed Chrome/Chromium, else undefined: Playwright's own Chromium
 * (`bunx playwright install chromium`). Status sistem shows which one renders use.
 */
export async function systemChromePath(): Promise<string | undefined> {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  for (const candidate of SYSTEM_CHROME_PATHS) {
    if (await fs.access(candidate).then(() => true, () => false)) return candidate;
  }
  return undefined;
}

const idleSetting = Number(process.env.RENDER_BROWSER_IDLE_MS ?? 60_000);
export const renderBrowserPool = createBrowserPool(async () => {
  const executablePath = await systemChromePath();
  return chromium.launch({
    headless: true, executablePath,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
  });
}, Number.isFinite(idleSetting) && idleSetting >= 0 ? idleSetting : 60_000);

export const acquireRenderBrowser = renderBrowserPool.acquire;
export const closeRenderBrowser = renderBrowserPool.close;

/** Reusable cleanup for callers that run another render later in the same process. */
export const resetRenderBrowser = renderBrowserPool.reset;
