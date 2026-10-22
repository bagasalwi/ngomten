import { writable, type Readable } from "svelte/store";
import { htmlToCanvas } from "./client-renderer";

/**
 * Small pictures of carousel pages for the strip, drawn from the page's preview document with the
 * export's own pipeline (one hidden frame at a time, then a scaled canvas) instead of keeping one
 * live document per page. A page is redrawn only when its document changed, after a short pause
 * (typing), one page at a time; `urls` holds the current picture of each page.
 */
const hash = (text: string) => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };

export interface PageThumbnails {
  urls: Readable<Map<string, string>>;
  /** Ask for a page's picture; nothing happens when the one shown is already of this document. */
  request(id: string, html: string, width: number, height: number): void;
  forget(id: string): void;
  destroy(): void;
}

export function createPageThumbnails(thumbWidth = 270, delayMs = 600): PageThumbnails {
  const store = writable(new Map<string, string>());
  const shown = new Map<string, string>();
  const wanted = new Map<string, { key: string; html: string; width: number; height: number }>();
  const timers = new Map<string, number>();
  let running = false;
  let destroyed = false;

  async function drain() {
    if (running || destroyed) return;
    running = true;
    try {
      for (let next = wanted.entries().next(); !next.done && !destroyed; next = wanted.entries().next()) {
        const [id, job] = next.value;
        wanted.delete(id);
        if (shown.get(id) === job.key) continue;
        try {
          const canvas = await htmlToCanvas(job.html, job.width, job.height, thumbWidth / job.width);
          if (destroyed) return;
          shown.set(id, job.key);
          store.update((urls) => { const copy = new Map(urls); copy.set(id, canvas.toDataURL("image/jpeg", 0.82)); return copy; });
        } catch (error) {
          console.warn("[thumbnails] page skipped:", error instanceof Error ? error.message : error);
          shown.set(id, job.key);
        }
      }
    } finally {
      running = false;
      if (wanted.size && !destroyed) void drain();
    }
  }

  return {
    urls: { subscribe: store.subscribe },
    request(id, html, width, height) {
      const key = hash(html);
      if (shown.get(id) === key || wanted.get(id)?.key === key) return;
      window.clearTimeout(timers.get(id));
      timers.set(id, window.setTimeout(() => { timers.delete(id); wanted.set(id, { key, html, width, height }); void drain(); }, delayMs));
    },
    forget(id) {
      window.clearTimeout(timers.get(id));
      timers.delete(id); wanted.delete(id); shown.delete(id);
      store.update((urls) => { if (!urls.has(id)) return urls; const copy = new Map(urls); copy.delete(id); return copy; });
    },
    destroy() { destroyed = true; for (const timer of timers.values()) window.clearTimeout(timer); timers.clear(); wanted.clear(); },
  };
}
