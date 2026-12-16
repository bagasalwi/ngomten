import os from "node:os";
import { db, schema } from "@ngomten/database";

/** app_settings key the Status sistem page and /healthz read to tell whether the worker runs. */
export const WORKER_HEARTBEAT_KEY = "worker_heartbeat";

/** "Still alive": the time, this process and its lanes. Written by the main lane every 30 s. */
export async function writeWorkerHeartbeat(lanes: string[]): Promise<void> {
  const value = { at: new Date().toISOString(), pid: process.pid, host: os.hostname(), lanes };
  await db.insert(schema.appSettings)
    .values({ key: WORKER_HEARTBEAT_KEY, value, description: "Worker heartbeat (Status sistem)", updatedAt: new Date() })
    .onDuplicateKeyUpdate({ set: { value, updatedAt: new Date() } });
}
