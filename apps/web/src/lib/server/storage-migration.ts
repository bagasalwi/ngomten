import fs from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { FallbackStorage, getStorageProvider, LocalStorageProvider, S3StorageProvider, isNotFound, localStorageDir, storageSettingsFile } from "@ngomten/storage";

/**
 * Pindahkan file lama (Pengaturan → Penyimpanan): every file in the server's upload folder copied
 * to the bucket in charge, a file already there with the same size skipped, so a run that stopped
 * (a deploy, a restart) picks up where it was. Then "Hapus salinan di server" removes the disk's
 * copies, each only after the bucket answers with the same size. Progress lives in
 * storage-migration.json beside the settings file, so the page shows it after a reload.
 */
export interface MigrationState {
  phase: "idle" | "copying" | "copied" | "cleaning" | "cleaned" | "failed";
  total: number;
  done: number;
  copied: number;
  skipped: number;
  failed: number;
  bytesTotal: number;
  bytesDone: number;
  /** Files whose copy failed (a few, for the message). */
  failures: string[];
  /** After cleaning: files and bytes removed from the server's disk. */
  removed?: number;
  bytesFreed?: number;
  startedAt?: string;
  finishedAt?: string;
  /** Last progress write: a run that stopped writing (restart) shows as interrupted. */
  heartbeat?: string;
  error?: string;
}

const IDLE: MigrationState = { phase: "idle", total: 0, done: 0, copied: 0, skipped: 0, failed: 0, bytesTotal: 0, bytesDone: 0, failures: [] };
const stateFile = () => path.join(path.dirname(storageSettingsFile()), "storage-migration.json");
let running = false;

export function migrationState(): MigrationState & { interrupted: boolean } {
  let state: MigrationState = IDLE;
  try { state = { ...IDLE, ...JSON.parse(readFileSync(stateFile(), "utf8")) }; } catch { /* none yet */ }
  const busy = state.phase === "copying" || state.phase === "cleaning";
  const stale = busy && (!running) && (!state.heartbeat || Date.now() - Date.parse(state.heartbeat) > 60_000);
  return { ...state, interrupted: stale };
}

async function save(state: MigrationState) {
  const file = stateFile();
  const temp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(temp, JSON.stringify({ ...state, heartbeat: new Date().toISOString() }, null, 2), { mode: 0o600 });
  await fs.rename(temp, file);
}

/** Every file in the upload folder, without the working folders (.tmp, .chunked, .ngomten-check). */
async function localFiles(local: LocalStorageProvider): Promise<Array<{ key: string; size: number }>> {
  const root = local.getBaseDir();
  const out: Array<{ key: string; size: number }> = [];
  async function walk(dir: string, prefix: string) {
    for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      const key = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(full, key);
      else if (entry.isFile()) out.push({ key, size: (await fs.stat(full)).size });
    }
  }
  await walk(root, "");
  return out;
}

async function bucketSize(bucket: S3StorageProvider, key: string): Promise<number | null> {
  try { return await bucket.getSize(key); } catch (error) { if (isNotFound(error)) return null; throw error; }
}

const TYPES: Record<string, string> = {
  ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm", ".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".wav": "audio/wav",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml",
  ".json": "application/json", ".srt": "text/plain", ".vtt": "text/vtt", ".ttf": "font/ttf", ".otf": "font/otf", ".woff2": "font/woff2", ".zip": "application/zip",
};

/** The bucket in charge and the disk behind it; null while the disk is in charge. */
function stores(): { bucket: S3StorageProvider; local: LocalStorageProvider } | null {
  const storage = getStorageProvider();
  if (!(storage instanceof FallbackStorage) || !(storage.primary instanceof S3StorageProvider) || !storage.local) return null;
  return { bucket: storage.primary, local: storage.local };
}

async function inBatches<T>(items: T[], size: number, run: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) await run(items[next++]);
  }));
}

/** Starts (or resumes) copying the disk's files to the bucket in the background. */
export async function startMigration(): Promise<string | null> {
  if (running) return "Pemindahan sedang berjalan.";
  const pair = stores();
  if (!pair) return "Aktifkan bucket dulu, baru pindahkan file lama.";
  running = true;
  const files = await localFiles(pair.local).catch((error) => { running = false; throw error; });
  const state: MigrationState = { ...IDLE, phase: "copying", total: files.length, bytesTotal: files.reduce((sum, file) => sum + file.size, 0), startedAt: new Date().toISOString() };
  await save(state);
  void (async () => {
    let lastWrite = 0;
    try {
      await inBatches(files, 4, async (file) => {
        try {
          if ((await bucketSize(pair.bucket, file.key)) === file.size) state.skipped++;
          else {
            await pair.bucket.putFile(file.key, pair.local.getAbsoluteFilePath(file.key), TYPES[path.extname(file.key).toLowerCase()]);
            state.copied++;
          }
        } catch (error) {
          state.failed++;
          if (state.failures.length < 5) state.failures.push(`${file.key}: ${error instanceof Error ? error.message : String(error)}`.slice(0, 200));
        }
        state.done++;
        state.bytesDone += file.size;
        if (Date.now() - lastWrite > 2000) { lastWrite = Date.now(); await save(state).catch(() => undefined); }
      });
      state.phase = state.failed ? "failed" : "copied";
      if (state.failed) state.error = `${state.failed} file belum tersalin. Jalankan lagi untuk mencoba file itu saja.`;
    } catch (error) {
      state.phase = "failed";
      state.error = error instanceof Error ? error.message : String(error);
    } finally {
      state.finishedAt = new Date().toISOString();
      running = false;
      await save(state).catch(() => undefined);
    }
  })();
  return null;
}

/**
 * Hapus salinan di server: after a full copy, each disk file whose bucket copy has the same size
 * is removed (one that differs or is missing stays). Empty folders stay; they hold no space.
 */
export async function startLocalCleanup(): Promise<string | null> {
  if (running) return "Proses lain sedang berjalan.";
  const pair = stores();
  if (!pair) return "Bucket tidak aktif.";
  const before = migrationState();
  if (before.phase !== "copied" && before.phase !== "cleaned") return "Pindahkan semua file lama dulu (tanpa gagal), baru hapus salinan di server.";
  running = true;
  const files = await localFiles(pair.local).catch((error) => { running = false; throw error; });
  const state: MigrationState = { ...before, phase: "cleaning", removed: 0, bytesFreed: 0, total: files.length, done: 0, failures: [], failed: 0, error: undefined };
  await save(state);
  void (async () => {
    let lastWrite = 0;
    try {
      await inBatches(files, 4, async (file) => {
        try {
          if ((await bucketSize(pair.bucket, file.key)) === file.size) {
            await fs.rm(pair.local.getAbsoluteFilePath(file.key), { force: true });
            state.removed = (state.removed || 0) + 1;
            state.bytesFreed = (state.bytesFreed || 0) + file.size;
          } else {
            state.failed++;
            if (state.failures.length < 5) state.failures.push(`${file.key}: belum ada di bucket, disimpan`);
          }
        } catch (error) {
          state.failed++;
          if (state.failures.length < 5) state.failures.push(`${file.key}: ${error instanceof Error ? error.message : String(error)}`.slice(0, 200));
        }
        state.done++;
        if (Date.now() - lastWrite > 2000) { lastWrite = Date.now(); await save(state).catch(() => undefined); }
      });
      state.phase = "cleaned";
      if (state.failed) state.error = `${state.failed} file tetap di server (belum sama di bucket).`;
    } catch (error) {
      state.phase = "failed";
      state.error = error instanceof Error ? error.message : String(error);
    } finally {
      state.finishedAt = new Date().toISOString();
      running = false;
      await save(state).catch(() => undefined);
    }
  })();
  return null;
}

/** Files and bytes in the server's upload folder (the settings page's "di server" line). */
export async function localUsage(): Promise<{ files: number; bytes: number }> {
  const local = new LocalStorageProvider(localStorageDir());
  const files = await localFiles(local);
  return { files: files.length, bytes: files.reduce((sum, file) => sum + file.size, 0) };
}
