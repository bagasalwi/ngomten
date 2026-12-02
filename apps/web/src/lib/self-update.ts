/**
 * Pembaruan aplikasi (Pengaturan): what the page and the server share. The update itself is the
 * fixed script `scripts/self-update.sh`; these are the words for its steps and the reading of what
 * git and the script's status file say.
 */
export const UPDATE_STEPS = [
  ["check", "Memeriksa repositori"],
  ["stop", "Menghentikan layanan"],
  ["backup", "Mencadangkan database"],
  ["pull", "Mengambil kode terbaru"],
  ["install", "Memasang dependensi"],
  ["migrate", "Menjalankan migrasi database"],
  ["build", "Membangun aplikasi"],
  ["start", "Menyalakan layanan"],
] as const;
export type UpdateStep = (typeof UPDATE_STEPS)[number][0] | "done";

export interface UpdateCommit { hash: string; subject: string; date: string }
export interface UpdateRun {
  state: "running" | "done" | "failed";
  step: UpdateStep;
  message: string;
  from: string;
  to: string;
  backup: string;
  migrations: string[];
  rolledBack: boolean;
  startedAt: string;
  finishedAt: string | null;
}
export interface UpdateInfo {
  /** SELF_UPDATE=1 in the server's .env. */
  enabled: boolean;
  /** Why the button cannot work here ("" when it can): no git checkout, no systemd-run. */
  unavailable: string;
  branch: string;
  current: UpdateCommit | null;
  /** Whether origin was asked just now; false = what the last fetch knew. */
  checked: boolean;
  checkError: string;
  incoming: UpdateCommit[];
  /** Commits here that origin does not have: the update cannot fast-forward. */
  ahead: number;
  /** Tracked files changed on the server. */
  dirty: boolean;
  /** Migration files the update adds (file names). */
  migrations: string[];
  runningJobs: number;
  run: UpdateRun | null;
  log: string;
}

/** `git log --format=%h%x09%cI%x09%s` lines as commits (a subject may hold tabs). */
export function parseCommits(text: string): UpdateCommit[] {
  return text.split("\n").map((line) => line.trimEnd()).filter(Boolean).map((line) => {
    const [hash, date, ...subject] = line.split("\t");
    return { hash, date: date || "", subject: subject.join("\t") };
  }).filter((commit) => /^[0-9a-f]{4,40}$/.test(commit.hash));
}

/** The migration files among added paths, oldest first, as file names. */
export function migrationFiles(paths: string): string[] {
  return paths.split("\n").map((path) => /^packages\/database\/drizzle\/([0-9A-Za-z_.-]+\.sql)$/.exec(path.trim())?.[1]).filter((name): name is string => Boolean(name)).sort();
}

/**
 * The script's status file as a run. A run that says "running" while its process is gone ended
 * without a report (the server went down, the unit was killed): it is shown as failed.
 */
export function readRun(raw: unknown, alive: (pid: number) => boolean): UpdateRun | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  const state = data.state === "done" || data.state === "failed" || data.state === "running" ? data.state : null;
  if (!state) return null;
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  const step = [...UPDATE_STEPS.map(([id]) => id), "done"].includes(text(data.step)) ? (text(data.step) as UpdateStep) : "check";
  const run: UpdateRun = {
    state, step, message: text(data.message), from: text(data.from), to: text(data.to), backup: text(data.backup),
    migrations: Array.isArray(data.migrations) ? data.migrations.filter((name): name is string => typeof name === "string") : [],
    rolledBack: data.rolledBack === true, startedAt: text(data.startedAt), finishedAt: text(data.finishedAt) || null,
  };
  if (state === "running" && !(typeof data.pid === "number" && alive(data.pid))) {
    return { ...run, state: "failed", message: "Pembaruan terhenti tanpa laporan. Periksa layanan di server (lihat .update/update.log)." };
  }
  return run;
}

/** Why "Perbarui sekarang" is not offered, or "" when it is. */
export function updateBlocker(info: Pick<UpdateInfo, "enabled" | "unavailable" | "incoming" | "ahead" | "dirty" | "run">): string {
  if (!info.enabled) return "Pembaruan dari halaman ini belum diaktifkan di server.";
  if (info.unavailable) return info.unavailable;
  if (info.run?.state === "running") return "Pembaruan sedang berjalan.";
  if (info.dirty) return "Ada perubahan file di server yang belum di-commit. Bereskan dulu lewat SSH.";
  if (info.ahead > 0) return "Server punya commit yang belum ada di repositori, jadi tidak bisa diperbarui otomatis. Perbarui lewat SSH.";
  if (!info.incoming.length) return "Aplikasi sudah di versi terbaru.";
  return "";
}

/** The steps a run shows: backup and migration only when the update brings migrations. */
export function shownSteps(withMigrations: boolean) {
  return UPDATE_STEPS.filter(([id]) => withMigrations || (id !== "backup" && id !== "migrate"));
}
