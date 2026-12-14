import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { adminGuard } from "$lib/server/auth";
import { isSameOrigin } from "$lib/server/users";
import {
  envS3Settings, getStorageProvider, localStorageDir, publicS3Settings, readStorageSettings, s3Provider, storageSecretsReady,
  validateS3Settings, writeStorageSettings, type BucketProvider, type S3Settings,
} from "@ngomten/storage";
import { localUsage, migrationState, startLocalCleanup, startMigration } from "$lib/server/storage-migration";

/**
 * Penyimpanan (Pengaturan, App Admin): where files are stored. GET the state (never the secret
 * key); PUT a bucket (Cloudflare R2, Amazon S3, MinIO or another S3-compatible store), tried
 * before it is saved; POST { action } for test, activate, deactivate, migrate and clean-local.
 */
async function state() {
  const saved = readStorageSettings();
  const env = envS3Settings();
  const storage = getStorageProvider();
  return {
    active: storage.kind,
    source: env ? "env" : saved?.driver === "s3" ? "settings" : "local",
    env: env ? publicS3Settings(env) : null,
    saved: publicS3Settings(saved?.s3),
    bucketUsed: Boolean(saved?.bucketUsed),
    secretsReady: storageSecretsReady(),
    localDir: localStorageDir(),
    local: await localUsage().catch(() => null),
    migration: migrationState(),
    updatedAt: saved?.updatedAt ?? null,
  };
}

const PROVIDERS: BucketProvider[] = ["r2", "s3", "minio", "other"];

/** The form's bucket, the saved secret kept when the field is left empty. */
function bucketFrom(body: any): S3Settings {
  const saved = readStorageSettings()?.s3;
  const provider = PROVIDERS.includes(body?.provider) ? body.provider as BucketProvider : "r2";
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const accessKeyId = text(body?.accessKeyId) || saved?.accessKeyId || "";
  return {
    provider,
    endpoint: text(body?.endpoint).replace(/\/+$/, ""),
    region: text(body?.region) || "auto",
    bucket: text(body?.bucket),
    accessKeyId,
    // A new access key needs its own secret; the same key keeps the saved one.
    secretAccessKey: text(body?.secretAccessKey) || (saved && accessKeyId === saved.accessKeyId ? saved.secretAccessKey : ""),
    publicUrlBase: text(body?.publicUrlBase).replace(/\/+$/, ""),
  };
}

/** Write, read back and delete a small file: the message says what the store answered. */
async function tryBucket(bucket: S3Settings): Promise<string | null> {
  try {
    await s3Provider(bucket).check();
    return null;
  } catch (error: any) {
    const status = error?.$metadata?.httpStatusCode;
    const name = error?.name || error?.Code || "";
    if (status === 403 || /AccessDenied|InvalidAccessKeyId|SignatureDoesNotMatch|Unauthorized/i.test(name)) return "Bucket menolak kunci ini. Periksa Access Key ID, Secret Access Key, dan izin Object Read & Write.";
    if (status === 404 || /NoSuchBucket/i.test(name)) return `Bucket "${bucket.bucket}" tidak ditemukan di endpoint ini.`;
    if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|fetch failed|SSL|handshake|certificate/i.test(`${error?.code || ""} ${error?.message || ""}`)) return bucket.provider === "r2"
      ? "Endpoint tidak bisa dihubungi. Periksa Account ID di alamatnya (Cloudflare → R2 → S3 API)."
      : "Endpoint tidak bisa dihubungi dari server. Periksa alamatnya.";
    return `Bucket belum bisa dipakai: ${String(error?.message || name || error).slice(0, 200)}`;
  }
}

export const GET: RequestHandler = async ({ locals }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  return json(await state());
};

/** PUT — save a bucket (after a successful try). `activate: true` also puts it in charge. */
export const PUT: RequestHandler = async ({ locals, request, url }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  if (envS3Settings()) return json({ error: "Penyimpanan diatur di .env (STORAGE_DRIVER). Ubah di sana." }, { status: 409 });
  if (!storageSecretsReady()) return json({ error: "Atur STORAGE_SECRETS_KEY di .env dulu (32 byte, base64), lalu muat ulang halaman ini." }, { status: 409 });
  const body = await request.json().catch(() => null);
  const bucket = bucketFrom(body);
  const invalid = validateS3Settings(bucket);
  if (invalid) return json({ error: invalid }, { status: 400 });
  const failed = await tryBucket(bucket);
  if (failed) return json({ error: failed }, { status: 400 });
  const saved = readStorageSettings();
  writeStorageSettings({ driver: body?.activate === true ? "s3" : saved?.driver ?? "local", s3: bucket, bucketUsed: saved?.bucketUsed, updatedBy: (locals as any).user?.email });
  return json(await state());
};

/** POST { action: "test" | "activate" | "deactivate" | "migrate" | "clean-local", ...bucket for test }. */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const action = body?.action;
  if (action === "test") {
    const bucket = bucketFrom(body);
    const invalid = validateS3Settings(bucket);
    if (invalid) return json({ error: invalid }, { status: 400 });
    const failed = await tryBucket(bucket);
    return failed ? json({ error: failed }, { status: 400 }) : json({ ok: true });
  }
  if (envS3Settings() && (action === "activate" || action === "deactivate")) return json({ error: "Penyimpanan diatur di .env (STORAGE_DRIVER). Ubah di sana." }, { status: 409 });
  const saved = readStorageSettings();
  if (action === "activate" || action === "deactivate") {
    if (!saved?.s3) return json({ error: "Simpan bucket dulu." }, { status: 400 });
    if (action === "activate") {
      const failed = await tryBucket(saved.s3);
      if (failed) return json({ error: failed }, { status: 400 });
    }
    writeStorageSettings({ ...saved, driver: action === "activate" ? "s3" : "local", updatedBy: (locals as any).user?.email });
    return json(await state());
  }
  if (action === "migrate" || action === "clean-local") {
    const refused = action === "migrate" ? await startMigration() : await startLocalCleanup();
    return refused ? json({ error: refused }, { status: 409 }) : json(await state(), { status: 202 });
  }
  return json({ error: "Aksi tidak dikenal." }, { status: 400 });
};
