import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Storage settings saved from Pengaturan → Penyimpanan: a bucket (Cloudflare R2, Amazon S3, MinIO
 * or any S3-compatible store) or the server's disk. Kept in a small JSON file beside the upload
 * folder (STORAGE_SETTINGS_FILE, default <upload folder>/../storage-settings.json, mode 600) so the
 * web, worker and social services read the same choice without a database round trip; the secret
 * key is encrypted with AES-256-GCM (STORAGE_SECRETS_KEY, else SOCIAL_SECRETS_KEY: 32 bytes,
 * base64) and never sent to the browser. .env (STORAGE_DRIVER=r2…) still wins over this file.
 */
export type BucketProvider = "r2" | "s3" | "minio" | "other";

export interface S3Settings {
  provider: BucketProvider;
  /** https://<account id>.r2.cloudflarestorage.com for R2; empty for Amazon S3 (the region decides). */
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Optional public address of the bucket (r2.dev or a custom domain); files are served through Ngomten either way. */
  publicUrlBase: string;
}

export interface StorageSettings {
  driver: "local" | "s3";
  /** The saved bucket (kept when switching back to the disk, so it can be turned on again). */
  s3?: S3Settings;
  /** The bucket has been in charge at some point: it may hold files the disk does not. */
  bucketUsed?: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

/** The checkout's root: the nearest folder up from the working directory whose package.json has
 * workspaces. Web, worker and scripts start in different folders, so a relative default would
 * split the uploads between them. */
export function repoRoot(start = process.cwd()): string {
  let dir = path.resolve(start);
  for (;;) {
    try {
      if (JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")).workspaces) return dir;
    } catch { /* no package.json here */ }
    const parent = path.dirname(dir);
    if (parent === dir) return path.resolve(start);
    dir = parent;
  }
}

/** The server's upload folder: STORAGE_LOCAL_DIR (a relative one counts from the checkout), else
 * storage/uploads in the checkout. */
export const localStorageDir = () => {
  const set = process.env.STORAGE_LOCAL_DIR;
  return set ? path.resolve(repoRoot(), set) : path.join(repoRoot(), "storage", "uploads");
};
const LOCAL_DIR = localStorageDir;
export const storageSettingsFile = () => process.env.STORAGE_SETTINGS_FILE || path.join(path.dirname(path.resolve(LOCAL_DIR())), "storage-settings.json");

function secretsKey(env: Record<string, string | undefined> = process.env): Buffer | null {
  const value = env.STORAGE_SECRETS_KEY || env.SOCIAL_SECRETS_KEY;
  if (!value) return null;
  const key = Buffer.from(value, "base64");
  return key.length === 32 ? key : null;
}

/** Whether the server can keep a bucket's secret key (a secrets key is set in .env). */
export const storageSecretsReady = () => Boolean(secretsKey());

function encrypt(plain: string): string {
  const key = secretsKey();
  if (!key) throw new Error("Atur STORAGE_SECRETS_KEY (atau SOCIAL_SECRETS_KEY) di .env dulu: 32 byte, base64.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(":");
}

function decrypt(stored: string): string {
  const [version, iv, tag, data] = stored.split(":");
  const key = secretsKey();
  if (version !== "v1" || !iv || !tag || !data || !key) throw new Error("Kunci rahasia penyimpanan tidak bisa dibaca.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

let checkedAt = 0;
let lastVersion = "none";

/** Changes when the settings file changes; looked at once every 3 seconds at most. */
export function storageSettingsVersion(): string {
  const now = Date.now();
  if (now - checkedAt < 3000) return lastVersion;
  checkedAt = now;
  try {
    const stat = statSync(storageSettingsFile());
    lastVersion = `${stat.mtimeMs}:${stat.size}`;
  } catch {
    lastVersion = "none";
  }
  return lastVersion;
}

/** The saved settings with the secret key readable, or null when nothing was saved (or it cannot be read). */
export function readStorageSettings(): StorageSettings | null {
  let raw: any;
  try {
    raw = JSON.parse(readFileSync(storageSettingsFile(), "utf8"));
  } catch {
    return null;
  }
  try {
    const s3 = raw?.s3 ? { ...raw.s3, secretAccessKey: raw.s3.secretAccessKey ? decrypt(String(raw.s3.secretAccessKey)) : "" } as S3Settings : undefined;
    return { driver: raw?.driver === "s3" ? "s3" : "local", s3, bucketUsed: raw?.bucketUsed === true || raw?.driver === "s3", updatedAt: raw?.updatedAt, updatedBy: raw?.updatedBy };
  } catch (error) {
    // A file that cannot be decrypted (the secrets key changed) leaves the disk in charge, loudly.
    console.error("[storage] storage-settings.json cannot be read:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** Saves the settings (the secret encrypted), atomically; every service sees it within seconds. */
export function writeStorageSettings(settings: StorageSettings): void {
  const file = storageSettingsFile();
  const stored = {
    ...settings,
    bucketUsed: settings.bucketUsed || settings.driver === "s3",
    s3: settings.s3 ? { ...settings.s3, secretAccessKey: settings.s3.secretAccessKey ? encrypt(settings.s3.secretAccessKey) : "" } : undefined,
    updatedAt: new Date().toISOString(),
  };
  mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(stored, null, 2), { mode: 0o600 });
  renameSync(temp, file);
  checkedAt = 0;
}

/** What the browser may see: everything but the secret key (only whether one is saved). */
export function publicS3Settings(settings: S3Settings | undefined | null) {
  if (!settings) return null;
  const { secretAccessKey, accessKeyId, ...rest } = settings;
  return { ...rest, accessKeyId: accessKeyId ? `${accessKeyId.slice(0, 4)}…${accessKeyId.slice(-4)}` : "", hasSecret: Boolean(secretAccessKey) };
}

/** Problems with bucket settings before they are tried, in Indonesian; null when they look right. */
export function validateS3Settings(settings: Partial<S3Settings>): string | null {
  if (!settings.bucket?.trim()) return "Isi nama bucket.";
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(settings.bucket.trim())) return "Nama bucket hanya huruf kecil, angka, titik, dan tanda hubung (3–63 karakter).";
  if (settings.provider !== "s3" && !settings.endpoint?.trim()) return "Isi endpoint bucket.";
  if (settings.endpoint?.trim() && !/^https?:\/\/[^\s/]+/.test(settings.endpoint.trim())) return "Endpoint harus berupa alamat http(s), misalnya https://<account-id>.r2.cloudflarestorage.com.";
  if (settings.publicUrlBase?.trim() && !/^https:\/\/[^\s]+$/.test(settings.publicUrlBase.trim())) return "URL publik harus diawali https://.";
  if (!settings.accessKeyId?.trim()) return "Isi Access Key ID.";
  if (!settings.secretAccessKey?.trim()) return "Isi Secret Access Key.";
  return null;
}
