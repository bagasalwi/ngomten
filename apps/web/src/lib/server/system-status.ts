/**
 * Status sistem (App Admin): what this install has and lacks, each with how to fix it. Every check is
 * bounded (a few seconds at most) and the whole report is cached for 30 s, so opening the page or the
 * dashboard never weighs on the server. /healthz uses only the cheap database + worker part.
 */
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq, sql } from "drizzle-orm";
import { db, schema, getAiConfig, getTranscriptionConfig } from "@ngomten/database";
import { aiReady } from "@ngomten/shared";
import { localStorageDir, readStorageSettings, repoRoot } from "@ngomten/storage";
import { secretsConfigured } from "@ngomten/publishing";
import { pushEnabled } from "@ngomten/content-engine/src/push";
import { mailEnabled } from "$lib/server/mail";

export type CheckState = "ok" | "warn" | "fail" | "off";
export interface StatusCheck {
  id: string;
  group: "Server" | "Alat" | "Layanan";
  label: string;
  state: CheckState;
  /** What was found, in a short sentence. */
  detail: string;
  /** How to fix it (only when not ok). */
  fix?: string;
  /** A page in the app where it is set. */
  href?: string;
}
export interface SystemStatus { checkedAt: string; version: string; checks: StatusCheck[]; problems: number }

const WORKER_HEARTBEAT_KEY = "worker_heartbeat";
const STALE_HEARTBEAT_MS = 2 * 60 * 1000;

/** A tool's first output line (its version), or null when it is missing or hangs. */
function toolVersion(command: string, args: string[], timeoutMs = 4000): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      execFile(command, args, { timeout: timeoutMs, maxBuffer: 256 * 1024 }, (error, stdout, stderr) => {
        if (error && !(stdout || stderr)) return resolve(null);
        resolve(String(stdout || stderr).split("\n").find((line) => line.trim())?.trim() || null);
      });
    } catch { resolve(null); }
  });
}

/** "500M", "25mb", "1G" or a byte count → bytes; NaN when unreadable. */
export function parseSize(value: string | undefined): number {
  const match = /^\s*(\d+(?:\.\d+)?)\s*([kmg]?)b?\s*$/i.exec(value || "");
  if (!match) return NaN;
  const unit = { "": 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3 }[match[2].toLowerCase() as "" | "k" | "m" | "g"];
  return Math.round(Number(match[1]) * unit);
}

/** The checkout: from the working directory, else from where this code sits (a build inside it). */
function checkoutRoot(): string {
  const fromCwd = repoRoot();
  if (existsSync(path.join(fromCwd, "packages", "database", "drizzle"))) return fromCwd;
  return repoRoot(path.dirname(fileURLToPath(import.meta.url)));
}

/** The checkout's commit (short) for "Versi"; "" when this is not a git checkout. */
function gitVersion(root: string): string {
  try {
    const head = readFileSync(path.join(root, ".git", "HEAD"), "utf8").trim();
    if (!head.startsWith("ref: ")) return head.slice(0, 7);
    const ref = head.slice(5);
    const loose = path.join(root, ".git", ref);
    if (existsSync(loose)) return readFileSync(loose, "utf8").trim().slice(0, 7);
    const packed = readFileSync(path.join(root, ".git", "packed-refs"), "utf8").split("\n").find((line) => line.endsWith(` ${ref}`));
    return packed ? packed.slice(0, 7) : "";
  } catch { return ""; }
}

/** The worker's last "still alive", and whether it is recent. */
export async function workerHeartbeat(): Promise<{ at: Date | null; alive: boolean; lanes: string[] }> {
  const [row] = await db.select({ value: schema.appSettings.value }).from(schema.appSettings).where(eq(schema.appSettings.key, WORKER_HEARTBEAT_KEY)).limit(1);
  const at = row?.value?.at ? new Date(row.value.at) : null;
  return { at, alive: !!at && Date.now() - at.getTime() < STALE_HEARTBEAT_MS, lanes: Array.isArray(row?.value?.lanes) ? row.value.lanes : [] };
}

const ago = (date: Date) => {
  const seconds = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  return seconds < 90 ? `${seconds} detik lalu` : seconds < 5400 ? `${Math.round(seconds / 60)} menit lalu` : `${Math.round(seconds / 3600)} jam lalu`;
};

async function serverChecks(root: string): Promise<StatusCheck[]> {
  const checks: StatusCheck[] = [];

  // Database and its migrations.
  try {
    const [[row]] = await db.execute(sql`SELECT VERSION() AS version`) as any;
    checks.push({ id: "database", group: "Server", label: "Database", state: "ok", detail: `Terhubung (${String(row?.version || "MariaDB/MySQL").split("-")[0]}).` });
  } catch (error: any) {
    checks.push({ id: "database", group: "Server", label: "Database", state: "fail", detail: `Tidak terhubung: ${error?.message || error}`, fix: "Periksa DATABASE_URL di .env dan apakah MariaDB berjalan." });
    return checks;
  }
  const migrationsDir = path.join(root, "packages", "database", "drizzle");
  let files: string[] = [];
  try { files = readdirSync(migrationsDir).filter((name) => /^\d{4}_[\w.-]+\.sql$/.test(name)); } catch { /* reported below */ }
  if (!files.length) {
    checks.push({ id: "migrations", group: "Server", label: "Migrasi database", state: "warn", detail: `Folder migrasi tidak ditemukan (${migrationsDir}).`, fix: "Jalankan web dari folder checkout Ngomten (WorkingDirectory di unit systemd)." });
  } else try {
    const [rows] = await db.execute(sql`SELECT name FROM schema_migrations`) as any;
    const done = new Set((rows as Array<{ name: string }>).map((row) => row.name));
    const pending = files.filter((name) => !done.has(name)).sort();
    checks.push(pending.length
      ? { id: "migrations", group: "Server", label: "Migrasi database", state: "fail", detail: `${pending.length} migrasi belum dijalankan (${pending.slice(0, 3).join(", ")}${pending.length > 3 ? ", …" : ""}).`, fix: "Jalankan bun run db:migrate di server, lalu nyalakan ulang web dan worker." }
      : { id: "migrations", group: "Server", label: "Migrasi database", state: "ok", detail: `Semua ${files.length} migrasi tercatat.` });
  } catch {
    checks.push({ id: "migrations", group: "Server", label: "Migrasi database", state: "warn", detail: "Belum ada catatan migrasi (tabel schema_migrations).", fix: "Kalau database sudah di versi ini, tandai sekali dengan bun run db:migrate --baseline." });
  }

  // Worker and the queue.
  const beat = await workerHeartbeat().catch(() => ({ at: null, alive: false, lanes: [] as string[] }));
  checks.push(beat.alive
    ? { id: "worker", group: "Server", label: "Worker", state: "ok", detail: `Berjalan (terakhir terlihat ${ago(beat.at!)}; jalur: ${beat.lanes.join(", ") || "utama"}).` }
    : { id: "worker", group: "Server", label: "Worker", state: "fail", detail: beat.at ? `Tidak terlihat sejak ${ago(beat.at)}.` : "Belum pernah terlihat.", fix: "Tanpa worker tidak ada yang diproses: download, caption, dan render diam. Nyalakan layanan ngomten-worker (systemctl start ngomten-worker) dan lihat lognya." });
  const [[stuck]] = await db.execute(sql`SELECT COUNT(*) AS n FROM jobs WHERE status = 'pending' AND scheduled_at < UTC_TIMESTAMP() - INTERVAL 15 MINUTE`) as any;
  const waiting = Number(stuck?.n || 0);
  checks.push(waiting
    ? { id: "queue", group: "Server", label: "Antrean proses", state: "warn", detail: `${waiting} pekerjaan menunggu lebih dari 15 menit.`, fix: "Biasanya worker mati atau sangat sibuk. Lihat Antrean proses.", href: "/jobs" }
    : { id: "queue", group: "Server", label: "Antrean proses", state: "ok", detail: "Tidak ada yang tertahan." });

  // Storage.
  const settings = readStorageSettings();
  const bucket = (process.env.STORAGE_DRIVER || "").match(/^(s3|minio|r2)$/) || settings?.driver === "s3";
  const dir = localStorageDir();
  try {
    await fs.mkdir(dir, { recursive: true });
    const probe = path.join(dir, `.status-${process.pid}`);
    await fs.writeFile(probe, "ok");
    await fs.rm(probe, { force: true });
    const stats = await fs.statfs(dir);
    const free = stats.bavail * stats.bsize;
    const share = free / (stats.blocks * stats.bsize);
    const freeText = `${(free / 1024 ** 3).toFixed(1)} GB kosong (${Math.round(share * 100)}%)`;
    const low = free < 2 * 1024 ** 3 || share < 0.1;
    checks.push({
      id: "storage", group: "Server", label: "Penyimpanan", state: low ? "warn" : "ok",
      detail: `${bucket ? "Bucket aktif; folder lokal" : "Disk server"} ${dir}: ${freeText}.`,
      ...(low ? { fix: "Disk hampir penuh: render dan unggahan akan gagal. Kosongkan disk atau pindahkan file ke bucket di Pengaturan → Penyimpanan." } : {}),
      href: "/settings#storage-title",
    });
  } catch (error: any) {
    checks.push({ id: "storage", group: "Server", label: "Penyimpanan", state: "fail", detail: `Folder ${dir} tidak bisa ditulisi (${error?.code || error?.message}).`, fix: "Isi STORAGE_LOCAL_DIR di .env dengan folder yang bisa ditulisi user layanan, lalu nyalakan ulang." });
  }

  // The web address and limits behind a reverse proxy.
  const publicUrl = process.env.PUBLIC_APP_URL || "";
  let publicOrigin = "";
  try { publicOrigin = new URL(publicUrl).origin; } catch { /* checked below */ }
  const origin = (process.env.ORIGIN || "").replace(/\/+$/, "");
  const bodyLimit = parseSize(process.env.BODY_SIZE_LIMIT);
  const problems: string[] = [];
  const fixes: string[] = [];
  if (!publicOrigin) { problems.push("PUBLIC_APP_URL kosong atau tidak valid"); fixes.push("Isi PUBLIC_APP_URL dengan alamat aplikasi, mis. https://konten.example.com."); }
  if (!origin) { problems.push("ORIGIN kosong"); fixes.push("Isi ORIGIN sama dengan alamat publik; tanpa itu tombol simpan ditolak di balik Caddy/Nginx."); }
  else if (publicOrigin && origin !== publicOrigin) { problems.push(`ORIGIN (${origin}) berbeda dari PUBLIC_APP_URL`); fixes.push("Samakan ORIGIN dengan alamat yang dibuka di browser."); }
  if (!(bodyLimit >= 20 * 1024 ** 2)) { problems.push(process.env.BODY_SIZE_LIMIT ? `BODY_SIZE_LIMIT ${process.env.BODY_SIZE_LIMIT} terlalu kecil` : "BODY_SIZE_LIMIT kosong (512 KB)"); fixes.push("Isi BODY_SIZE_LIMIT=500M supaya unggahan video tidak gagal."); }
  if ((process.env.SESSION_SECRET || "").length < 32) { problems.push("SESSION_SECRET kurang dari 32 karakter"); fixes.push("Buat dengan openssl rand -hex 32 (semua orang perlu masuk lagi)."); }
  checks.push(problems.length
    ? { id: "config", group: "Server", label: "Alamat & batas unggahan", state: problems.some((p) => p.startsWith("ORIGIN") || p.startsWith("PUBLIC")) ? "fail" : "warn", detail: `${problems.join("; ")}.`, fix: `${fixes.join(" ")} Ubah di .env lalu nyalakan ulang web.` }
    : { id: "config", group: "Server", label: "Alamat & batas unggahan", state: "ok", detail: `${publicOrigin}, unggahan sampai ${Math.round(bodyLimit / 1024 ** 2)} MB.` });
  return checks;
}

/** Playwright's own Chromium in its cache folder, if it was installed. */
function playwrightChromium(): string | null {
  const roots = [process.env.PLAYWRIGHT_BROWSERS_PATH, path.join(os.homedir(), ".cache", "ms-playwright")].filter(Boolean) as string[];
  for (const root of roots) {
    try {
      const dirs = readdirSync(root).filter((name) => /^chromium(_headless_shell)?-\d+$/.test(name)).sort().reverse();
      if (dirs.length) return path.join(root, dirs[0]);
    } catch { /* not there */ }
  }
  return null;
}

/** Where the worker finds yt-dlp (same order as @ngomten/media-processing ytDlpPath). */
function ytDlpCandidate(root: string): string {
  if (process.env.YT_DLP_PATH) return process.env.YT_DLP_PATH;
  try {
    const copies = readdirSync(path.join(root, ".tools")).filter((name) => /^yt-dlp-\d{4}\.\d{2}\.\d{2}$/.test(name)).sort();
    if (copies.length) return path.join(root, ".tools", copies.at(-1)!);
  } catch { /* no .tools */ }
  return ["/usr/local/bin/yt-dlp", "/usr/bin/yt-dlp"].find((candidate) => existsSync(candidate)) || "yt-dlp";
}

async function toolChecks(): Promise<StatusCheck[]> {
  const ffmpegPath = process.env.FFMPEG_PATH || "ffmpeg";
  const ffprobePath = process.env.FFPROBE_PATH || "ffprobe";
  const [ffmpeg, ffprobe] = await Promise.all([toolVersion(ffmpegPath, ["-version"]), toolVersion(ffprobePath, ["-version"])]);
  const ffVersion = (line: string | null) => /version\s+n?(\d+(?:\.\d+)*)/i.exec(line || "")?.[1] || "";
  const checks: StatusCheck[] = [];
  const ffm = ffVersion(ffmpeg);
  const old = ffm && Number(ffm.split(".")[0]) < 6;
  checks.push(!ffmpeg
    ? { id: "ffmpeg", group: "Alat", label: "ffmpeg", state: "fail", detail: "Tidak ditemukan.", fix: "Pasang ffmpeg 6.1 atau lebih baru (sudo apt install ffmpeg) atau isi FFMPEG_PATH." }
    : { id: "ffmpeg", group: "Alat", label: "ffmpeg", state: old ? "warn" : "ok", detail: `Versi ${ffm || "?"}${ffprobe ? ", ffprobe ada" : ", ffprobe tidak ditemukan"}.`, ...(old || !ffprobe ? { fix: "Butuh ffmpeg dan ffprobe 6.1 atau lebih baru." } : {}) });

  const configured = process.env.CHROME_PATH;
  const system = ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium"].find((candidate) => existsSync(candidate));
  const bundled = playwrightChromium();
  checks.push(configured
    ? { id: "chromium", group: "Alat", label: "Chromium (render gambar)", state: existsSync(configured) ? "ok" : "fail", detail: `CHROME_PATH: ${configured}${existsSync(configured) ? "" : " (tidak ada)"}.`, ...(existsSync(configured) ? {} : { fix: "Perbaiki CHROME_PATH atau hapus supaya Chromium lain dipakai." }) }
    : system ? { id: "chromium", group: "Alat", label: "Chromium (render gambar)", state: "ok", detail: `Chromium sistem: ${system}.` }
    : bundled ? { id: "chromium", group: "Alat", label: "Chromium (render gambar)", state: "ok", detail: `Chromium dari Playwright (${path.basename(bundled)}).` }
    : { id: "chromium", group: "Alat", label: "Chromium (render gambar)", state: "fail", detail: "Tidak ditemukan.", fix: "Jalankan bunx playwright install chromium (dan sudo bunx playwright install-deps chromium) sebagai user layanan, atau isi CHROME_PATH." });

  const ytdlp = ytDlpCandidate(checkoutRoot());
  const ytVersion = await toolVersion(ytdlp, ["--version"]);
  checks.push(ytVersion
    ? { id: "yt-dlp", group: "Alat", label: "yt-dlp (impor link video)", state: "ok", detail: `Versi ${ytVersion} (${ytdlp}).` }
    : { id: "yt-dlp", group: "Alat", label: "yt-dlp (impor link video)", state: "warn", detail: "Tidak ditemukan: video dari link TikTok, Facebook, dan X tidak bisa di-download.", fix: "Jalankan deploy/install-yt-dlp.sh sebagai user layanan, atau isi YT_DLP_PATH." });

  const transcription = await getTranscriptionConfig().catch(() => null);
  if (transcription?.provider === "openai-compatible") {
    checks.push(transcription.apiKey
      ? { id: "transcription", group: "Alat", label: "Transkripsi (subtitle otomatis)", state: "ok", detail: `API ${transcription.model} di ${new URL(transcription.apiBaseUrl).host}.`, href: "/settings#transcription-settings-title" }
      : { id: "transcription", group: "Alat", label: "Transkripsi (subtitle otomatis)", state: "warn", detail: "Provider API dipilih tetapi API key kosong.", fix: "Isi API key di Pengaturan → Transkripsi audio.", href: "/settings#transcription-settings-title" });
  } else {
    const { resolveWhisperLocal } = await import("@ngomten/transcription");
    const setup = await resolveWhisperLocal(transcription?.localModel || "").then((value) => ({ ok: true as const, value }), (error: Error) => ({ ok: false as const, error }));
    checks.push(setup.ok
      ? { id: "transcription", group: "Alat", label: "Transkripsi (subtitle otomatis)", state: "ok", detail: `whisper.cpp lokal, model ${setup.value.model}.`, href: "/settings#transcription-settings-title" }
      : { id: "transcription", group: "Alat", label: "Transkripsi (subtitle otomatis)", state: "warn", detail: setup.error.message, fix: "Jalankan scripts/setup-whisper.sh, atau pilih API (Groq/OpenAI) di Pengaturan → Transkripsi audio.", href: "/settings#transcription-settings-title" });
  }
  return checks;
}

async function serviceChecks(): Promise<StatusCheck[]> {
  const checks: StatusCheck[] = [];
  const ai = await getAiConfig();
  const ready = aiReady(ai.apiKey, ai.apiBaseUrl);
  checks.push(ready
    ? { id: "ai", group: "Layanan", label: "AI untuk caption", state: "ok", detail: `${ai.provider} · ${ai.model}${ai.fallbackModel ? ` (cadangan ${ai.fallbackModel})` : ""}.`, href: "/settings#ai-settings-title" }
    : { id: "ai", group: "Layanan", label: "AI untuk caption", state: "fail", detail: "Belum diatur: caption, judul, dan saran AI tidak dibuat.", fix: "Pilih provider dan isi API key di Pengaturan → AI untuk caption, lalu Tes koneksi AI.", href: "/settings#ai-settings-title" });
  const search = ai.webSearch === false ? "off" : ai.searchApiKey ? "tavily" : /gemini/i.test(ai.model) ? "gemini" : ai.provider === "anthropic" ? "none" : "proxy";
  checks.push(search === "off"
    ? { id: "search", group: "Layanan", label: "Riset web (cek fakta, Cari gambar)", state: "off", detail: "Dimatikan di Pengaturan.", href: "/settings#ai-web-search" }
    : search === "tavily" ? { id: "search", group: "Layanan", label: "Riset web (cek fakta, Cari gambar)", state: "ok", detail: "Tavily.", href: "/settings#ai-web-search" }
    : search === "gemini" ? { id: "search", group: "Layanan", label: "Riset web (cek fakta, Cari gambar)", state: "ok", detail: "Google Search lewat Gemini (Cari gambar butuh Tavily).", href: "/settings#ai-web-search" }
    : { id: "search", group: "Layanan", label: "Riset web (cek fakta, Cari gambar)", state: "warn", detail: search === "none" ? "Anthropic tidak mencari di web sendiri." : "Lewat proxy AI (jalan hanya bila proxy-nya punya pencarian).", fix: "Isi Tavily API key di Pengaturan supaya fakta dicek dan Cari gambar jalan.", href: "/settings#ai-web-search" });
  checks.push(mailEnabled()
    ? { id: "mail", group: "Layanan", label: "Email", state: "ok", detail: "SMTP diatur: Lupa password dan undangan lewat email." }
    : { id: "mail", group: "Layanan", label: "Email", state: "off", detail: "Tidak diatur: admin membagikan password sementara.", fix: "Opsional: isi SMTP_HOST, SMTP_USER, SMTP_PASSWORD, dan MAIL_FROM di .env." });
  checks.push(pushEnabled()
    ? { id: "push", group: "Layanan", label: "Notifikasi push", state: "ok", detail: "Kunci VAPID diatur." }
    : { id: "push", group: "Layanan", label: "Notifikasi push", state: "off", detail: "Tidak diatur.", fix: "Opsional: bun scripts/generate-vapid-keys.ts lalu isi VAPID_* di .env." });

  // Publishing: the key that encrypts sessions, then the local service.
  if (!secretsConfigured()) {
    checks.push({ id: "publishing", group: "Layanan", label: "Posting ke Instagram/TikTok", state: "off", detail: "Tidak diatur: hasil render di-download dan diposting sendiri.", fix: "Opsional: pasang apps/social-service dan isi SOCIAL_SECRETS_KEY, SOCIAL_SERVICE_TOKEN di .env (docs/social-publishing.md)." });
  } else {
    const base = (process.env.SOCIAL_SERVICE_URL || "http://127.0.0.1:3021").replace(/\/$/, "");
    const up = await fetch(`${base}/health`, { signal: AbortSignal.timeout(2500) }).then((response) => response.ok, () => false);
    checks.push(up && process.env.SOCIAL_SERVICE_TOKEN
      ? { id: "publishing", group: "Layanan", label: "Posting ke Instagram/TikTok", state: "ok", detail: "Layanan publikasi menjawab.", href: "/publishing" }
      : { id: "publishing", group: "Layanan", label: "Posting ke Instagram/TikTok", state: "fail", detail: up ? "SOCIAL_SERVICE_TOKEN kosong." : `Layanan publikasi di ${base} tidak menjawab.`, fix: "Nyalakan layanan ngomten-social dan samakan SOCIAL_SERVICE_TOKEN di .env-nya.", href: "/publishing" });
  }
  checks.push(process.env.SELF_UPDATE === "1"
    ? { id: "update", group: "Layanan", label: "Pembaruan dari Pengaturan", state: "ok", detail: "Aktif.", href: "/settings#update-title" }
    : { id: "update", group: "Layanan", label: "Pembaruan dari Pengaturan", state: "off", detail: "Mati: perbarui lewat SSH (git pull, bun run db:migrate, build).", fix: "Opsional: SELF_UPDATE=1 di .env (syaratnya di PRODUCTION.md)." });
  return checks;
}

let cached: { at: number; value: SystemStatus } | null = null;

/** The full report; cached 30 s unless `fresh`. */
export async function systemStatus(fresh = false): Promise<SystemStatus> {
  if (!fresh && cached && Date.now() - cached.at < 30_000) return cached.value;
  const root = checkoutRoot();
  const [server, tools, services] = await Promise.all([
    serverChecks(root),
    toolChecks().catch((error) => [{ id: "tools", group: "Alat" as const, label: "Alat", state: "warn" as const, detail: `Tidak bisa diperiksa: ${error?.message || error}` }]),
    serviceChecks().catch((error) => [{ id: "services", group: "Layanan" as const, label: "Layanan", state: "warn" as const, detail: `Tidak bisa diperiksa: ${error?.message || error}` }]),
  ]);
  const checks = [...server, ...tools, ...services];
  const value: SystemStatus = {
    checkedAt: new Date().toISOString(),
    version: gitVersion(root),
    checks,
    problems: checks.filter((check) => check.state === "fail" || check.state === "warn").length,
  };
  cached = { at: Date.now(), value };
  return value;
}

/** /healthz: database and worker only (cheap, nothing secret). */
export async function healthSummary(): Promise<{ ok: boolean; database: boolean; worker: boolean }> {
  const database = await db.execute(sql`SELECT 1`).then(() => true, () => false);
  const worker = database ? (await workerHeartbeat().catch(() => ({ alive: false }))).alive : false;
  return { ok: database, database, worker };
}


/**
 * The few things the dashboard warns an App Admin about without spawning any tool: AI, the worker,
 * the address/upload limits, and the upload folder. Returns the labels that need fixing.
 */
export async function essentialProblems(): Promise<{ aiReady: boolean; problems: string[] }> {
  const problems: string[] = [];
  const ai = await getAiConfig().catch(() => null);
  const ready = !!ai && aiReady(ai.apiKey, ai.apiBaseUrl);
  if (!ready) problems.push("AI belum diatur");
  if (!(await workerHeartbeat().catch(() => ({ alive: false }))).alive) problems.push("worker tidak berjalan");
  const origin = (process.env.ORIGIN || "").replace(/\/+$/, "");
  let publicOrigin = "";
  try { publicOrigin = new URL(process.env.PUBLIC_APP_URL || "").origin; } catch { /* below */ }
  if (!origin || (publicOrigin && origin !== publicOrigin)) problems.push("ORIGIN belum sesuai");
  if (!(parseSize(process.env.BODY_SIZE_LIMIT) >= 20 * 1024 ** 2)) problems.push("batas unggahan terlalu kecil");
  try { await fs.access(localStorageDir(), (await import("node:fs")).constants.W_OK); } catch { problems.push("folder unggahan tidak bisa ditulisi"); }
  return { aiReady: ready, problems };
}

/** Publishing can work at all here: the session key and the local service's token are set. */
export const publishingAvailable = () => secretsConfigured() && Boolean(process.env.SOCIAL_SERVICE_TOKEN);
