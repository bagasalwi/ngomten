import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";

/**
 * "Batalkan render" in the editor closes the render's row as cancelled (the web app does that); the
 * worker, which is encoding, looks at the row every two seconds and stops ffmpeg when it sees it.
 * `signal` goes to the encode; `cancelled()` asks the row once more (before the result is stored).
 */
export type RenderCancelWatch = { signal: AbortSignal; cancelled: () => Promise<boolean>; stop: () => void };

const readStatus = async (renderId: string): Promise<string | null> => {
  const [row] = await db.select({ status: schema.renders.status }).from(schema.renders).where(eq(schema.renders.id, renderId)).limit(1);
  return row?.status ?? null;
};

export function watchRenderCancel(renderId: string, options: { read?: (renderId: string) => Promise<string | null>; intervalMs?: number } = {}): RenderCancelWatch {
  const read = options.read ?? readStatus;
  const controller = new AbortController();
  const look = async (): Promise<boolean> => {
    if (controller.signal.aborted) return true;
    // A row that cannot be read is not a cancel: the render goes on.
    const status = await read(renderId).catch(() => null);
    if (status === "cancelled") controller.abort();
    return controller.signal.aborted;
  };
  const timer = setInterval(() => void look(), options.intervalMs ?? 2000);
  (timer as { unref?: () => void }).unref?.();
  return { signal: controller.signal, cancelled: look, stop: () => clearInterval(timer) };
}
