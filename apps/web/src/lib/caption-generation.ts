/**
 * The caption panel's requests: JSON calls that turn any failure into an Indonesian message, and
 * the poll of a "Buat 3 pilihan" run until it ends. No Svelte here, so tests drive it directly.
 */
import { CAPTION_GENERATION_STAGES, isOpenGeneration, type CaptionGenerationView } from "@mokusocial/caption-engine/src/generation";

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export const CONNECTION_LOST = "Koneksi terputus. Periksa internet lalu coba lagi.";

/** fetch + JSON; throws an Error whose message is the server's `error` (or `fallback`). */
export async function requestJson<T = any>(url: string, init: { method?: string; body?: unknown } = {}, fallback = "Permintaan gagal. Coba lagi.", fetchImpl: FetchLike = (input, options) => fetch(input, options)): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: init.method ?? "GET",
      ...(init.body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) }),
      cache: "no-store",
    });
  } catch {
    throw new Error(CONNECTION_LOST);
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof payload?.error === "string" && payload.error ? payload.error : fallback);
  return payload as T;
}

/** The waiting line and bar: "Mencari fakta…" 30%, "Menulis 3 pilihan…" 65%, … (null when nothing runs). */
export function generationProgress(view: CaptionGenerationView | null | undefined, starting = false): { label: string; progress: number } | null {
  if (view && isOpenGeneration(view.status)) return CAPTION_GENERATION_STAGES[view.stage ?? (view.status === "queued" ? "queued" : "facts")] ?? CAPTION_GENERATION_STAGES.facts;
  return starting ? { label: "Menyiapkan…", progress: 5 } : null;
}

/** "±40 dtk", "±2 mnt" (rounded up to a whole minute past 90 s). */
export function formatEta(seconds: number): string {
  if (seconds <= 90) return `±${Math.max(5, Math.round(seconds / 5) * 5)} dtk`;
  return `±${Math.ceil(seconds / 60)} mnt`;
}

/**
 * The details under the stage line: the try ("Percobaan 2 dari 3"), the place in the queue
 * ("Antrean: posisi 2 dari 4") and the estimate ("Perkiraan selesai ±40 dtk lagi"). Empty parts drop out.
 */
export function generationDetails(view: CaptionGenerationView | null | undefined, attempts = 3): string[] {
  if (!view || !isOpenGeneration(view.status)) return [];
  return [
    view.auto ? "Caption otomatis dari pemrosesan konten" : "",
    (view.attempt ?? 1) > 1 ? `Percobaan ${view.attempt} dari ${attempts}` : "",
    view.queue && view.queue.total > 1 ? `Antrean: posisi ${view.queue.position} dari ${view.queue.total}` : "",
    typeof view.etaSeconds === "number" ? `Perkiraan selesai ${formatEta(view.etaSeconds)} lagi` : "",
  ].filter(Boolean);
}

/** Waits `ms`, or less when the tab comes back into view (background tabs slow timers to a minute). */
function sleepUntilVisible(ms: number): Promise<void> {
  if (typeof document === "undefined") return new Promise((resolve) => setTimeout(resolve, ms));
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); resolve(); };
    const onVisible = () => { if (document.visibilityState === "visible") done(); };
    const timer = setTimeout(done, ms);
    document.addEventListener("visibilitychange", onVisible);
  });
}

export interface PollOptions {
  intervalMs?: number;
  /** Give up after this long (the server marks a stalled run failed after 6–10 minutes). */
  maxMs?: number;
  /** Network failures in a row before giving up. */
  maxFailures?: number;
  isCancelled?: () => boolean;
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export const POLL_GAVE_UP = "Belum ada kabar dari pembuatan caption. Muat ulang halaman untuk melihat hasilnya.";

/**
 * Polls a run every ~2 s until it is no longer queued/running; `onUpdate` gets each answer.
 * Resolves with the last answer (null when cancelled or the run is gone). Throws an Indonesian
 * message after repeated network failures or when it takes far too long.
 */
export async function pollGeneration(contentId: string, generationId: string, onUpdate: (view: CaptionGenerationView) => void, options: PollOptions = {}): Promise<CaptionGenerationView | null> {
  const interval = options.intervalMs ?? 2000;
  // Long enough for the queue and two automatic retries (20 s and 60 s apart).
  const maxMs = options.maxMs ?? 15 * 60_000;
  const maxFailures = options.maxFailures ?? 8;
  const sleep = options.sleep ?? sleepUntilVisible;
  const now = options.now ?? (() => Date.now());
  const fetchImpl = options.fetchImpl ?? ((input: string, init?: RequestInit) => fetch(input, init));
  const started = now();
  let failures = 0;
  for (;;) {
    await sleep(interval);
    if (options.isCancelled?.()) return null;
    try {
      const response = await fetchImpl(`/api/content/${encodeURIComponent(contentId)}/captions/generations/${encodeURIComponent(generationId)}`, { cache: "no-store" });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(String(response.status));
      const { generation } = (await response.json()) as { generation: CaptionGenerationView };
      failures = 0;
      if (options.isCancelled?.()) return null;
      onUpdate(generation);
      if (!isOpenGeneration(generation.status)) return generation;
    } catch {
      failures += 1;
      if (failures >= maxFailures) throw new Error(CONNECTION_LOST);
    }
    if (now() - started > maxMs) throw new Error(POLL_GAVE_UP);
  }
}
