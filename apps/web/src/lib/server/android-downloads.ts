import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { RENDER_NODE_DOWNLOADS_DIR } from "./render-node-downloads";

/**
 * The Android app (apps/android) offered on the Aplikasi Android page, from the same downloads
 * folder as the render node builds: ngomten-android-<version>[-debug].apk. Built on the server or a
 * laptop and copied there; no Play Store yet. Only signed-in members may download it.
 */
export const ANDROID_DOWNLOADS_DIR = process.env.ANDROID_DOWNLOADS_DIR || RENDER_NODE_DOWNLOADS_DIR;

export interface AndroidDownload {
  file: string;
  version: string;
  /** A debug build: for testing, signed with the debug key. */
  debug: boolean;
  size: number;
  /** When the file was put on the server (ISO). */
  addedAt: string;
}

const NAME = /^ngomten-android-(\d+\.\d+\.\d+)(-debug)?\.apk$/;

/** The parts of an APK's file name; null for any other name (also what the route refuses). */
export function parseAndroidName(file: string): Pick<AndroidDownload, "file" | "version" | "debug"> | null {
  const match = NAME.exec(file);
  return match ? { file, version: match[1], debug: Boolean(match[2]) } : null;
}

/** The APKs in the folder, newest version first (a release before a debug build of the same version). */
export async function listAndroidDownloads(dir = ANDROID_DOWNLOADS_DIR): Promise<AndroidDownload[]> {
  let names: string[];
  try { names = await readdir(dir); } catch { return []; }
  const out: AndroidDownload[] = [];
  for (const name of names) {
    const parsed = parseAndroidName(name);
    if (!parsed) continue;
    const info = await stat(path.join(dir, name)).catch(() => null);
    if (!info?.isFile()) continue;
    out.push({ ...parsed, size: info.size, addedAt: info.mtime.toISOString() });
  }
  const version = (value: string) => value.split(".").map(Number);
  return out.sort((a, b) => {
    const [av, bv] = [version(a.version), version(b.version)];
    for (let i = 0; i < 3; i++) if (av[i] !== bv[i]) return bv[i] - av[i];
    return Number(a.debug) - Number(b.debug);
  });
}
