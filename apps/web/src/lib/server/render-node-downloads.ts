import { readdir, stat } from "node:fs/promises";
import path from "node:path";

/**
 * The render node program (apps/render-node, `bun build --compile` for each OS) offered on the
 * Mesin render page, from a folder on the server (RENDER_NODE_DOWNLOADS_DIR, default
 * /var/lib/mokusocial/downloads): mokusocial-render-node-<version>-<os>-<arch>[.exe] and
 * SHA256SUMS.txt. Built on the server itself (GitHub Actions is not available for this repo), so
 * no GitHub release is needed. ffmpeg is not bundled: the node uses the one on the computer's PATH.
 */
export const RENDER_NODE_DOWNLOADS_DIR = process.env.RENDER_NODE_DOWNLOADS_DIR || "/var/lib/mokusocial/downloads";

export type NodeOs = "windows" | "linux" | "macos";
export type NodeArch = "x64" | "arm64";

export interface RenderNodeDownload {
  file: string;
  version: string;
  os: NodeOs;
  arch: NodeArch;
  /** "Windows (x64)", "macOS (Apple Silicon)", … */
  label: string;
  size: number;
}

const NAME = /^mokusocial-render-node-(\d+\.\d+\.\d+)-(windows|linux|macos)-(x64|arm64)(\.exe)?$/;
export const CHECKSUMS_FILE = "SHA256SUMS.txt";

const OS_LABEL: Record<NodeOs, string> = { windows: "Windows", linux: "Linux", macos: "macOS" };
const ARCH_LABEL: Record<NodeOs, Record<NodeArch, string>> = {
  windows: { x64: "x64", arm64: "ARM" },
  linux: { x64: "x64", arm64: "ARM64" },
  macos: { x64: "Intel", arm64: "Apple Silicon" },
};

/** The parts of a download's file name; null for any other name (also what the route refuses). */
export function parseDownloadName(file: string): Omit<RenderNodeDownload, "size"> | null {
  const match = NAME.exec(file);
  if (!match) return null;
  const os = match[2] as NodeOs, arch = match[3] as NodeArch;
  if ((os === "windows") !== Boolean(match[4])) return null;
  return { file, version: match[1], os, arch, label: `${OS_LABEL[os]} (${ARCH_LABEL[os][arch]})` };
}

/** A name the download route may serve: a node build, or the checksums. */
export const isDownloadName = (file: string): boolean => file === CHECKSUMS_FILE || parseDownloadName(file) !== null;

/** The builds in the folder, newest version first, Windows → macOS → Linux. */
export async function listRenderNodeDownloads(dir = RENDER_NODE_DOWNLOADS_DIR): Promise<RenderNodeDownload[]> {
  let names: string[];
  try { names = await readdir(dir); } catch { return []; }
  const order: Record<NodeOs, number> = { windows: 0, macos: 1, linux: 2 };
  const out: RenderNodeDownload[] = [];
  for (const name of names) {
    const parsed = parseDownloadName(name);
    if (!parsed) continue;
    const info = await stat(path.join(dir, name)).catch(() => null);
    if (!info?.isFile()) continue;
    out.push({ ...parsed, size: info.size });
  }
  const version = (value: string) => value.split(".").map(Number);
  return out.sort((a, b) => {
    const [av, bv] = [version(a.version), version(b.version)];
    for (let i = 0; i < 3; i++) if (av[i] !== bv[i]) return bv[i] - av[i];
    return order[a.os] - order[b.os] || a.arch.localeCompare(b.arch);
  });
}

/** How to put ffmpeg on the computer (the node needs it on PATH; it is not bundled). */
export const FFMPEG_INSTALL: Record<NodeOs, string> = {
  windows: "winget install Gyan.FFmpeg",
  macos: "brew install ffmpeg",
  linux: "sudo apt install ffmpeg",
};

/** The command that stores the server address and token on the computer (run once). */
export function connectCommand(file: string, server: string, token: string): string {
  const program = file.endsWith(".exe") ? `.\\${file}` : `./${file}`;
  return `${program} --connect ${server} ${token}`;
}
