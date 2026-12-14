import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand, ListObjectsV2Command, CopyObjectCommand, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { readStorageSettings, storageSettingsVersion, type S3Settings } from "./settings";

export * from "./settings";

export interface StorageProvider {
  put(storageKey: string, data: Buffer | Uint8Array | string, contentType?: string): Promise<{ storageKey: string; size: number }>;
  putFile(storageKey: string, filePath: string, contentType?: string): Promise<StoredFileInfo>;
  get(storageKey: string): Promise<Buffer>;
  getStream(storageKey: string, range?: StorageByteRange): Promise<StoredFileStream>;
  delete(storageKey: string): Promise<void>;
  getUrl(storageKey: string): string;
  exists(storageKey: string): Promise<boolean>;
  getSize(storageKey: string): Promise<number>;
  /** Every stored file under a key prefix ("content/<id>/"), with its size. */
  list(prefix: string): Promise<StoredFileInfo[]>;
  /** Removes every file under a key prefix (a deleted content's folder). */
  deletePrefix(prefix: string): Promise<void>;
  /** The same file under a second key, without reading it through this server where the store can. */
  copy(fromKey: string, toKey: string): Promise<void>;
  /** Rendered files (renders/, content/<id>/outputs/<id>/{carousel,video}/), for Bersihkan file render. */
  listRenderedFiles(): Promise<StoredFileInfo[]>;
  /** "local" or "s3": where new files go (the settings page and the asset tools show it). */
  readonly kind: "local" | "s3";
}

export interface StorageByteRange {
  start: number;
  end: number;
}

export interface StoredFileStream {
  body: ReadableStream<Uint8Array>;
  /** Number of bytes in this response, including when a range is requested. */
  size: number;
  contentType?: string;
}

export interface StoredFileInfo {
  storageKey: string;
  size: number;
  /** Last change (ms since 1970), when the store reports it. */
  modifiedAt?: number;
}

async function collectFiles(directory: string, keyPrefix: string, files: StoredFileInfo[]): Promise<void> {
  let entries;
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch (error: any) {
    if (error?.code === "ENOENT") return;
    throw error;
  }

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    const storageKey = path.posix.join(keyPrefix, entry.name);
    if (entry.isDirectory()) {
      await collectFiles(fullPath, storageKey, files);
    } else if (entry.isFile()) {
      const stats = await fs.stat(fullPath);
      files.push({ storageKey, size: stats.size, modifiedAt: stats.mtimeMs });
    }
  }
}

async function listDirectories(directory: string): Promise<import("node:fs").Dirent[]> {
  try {
    return (await fs.readdir(directory, { withFileTypes: true })).filter((entry) => entry.isDirectory());
  } catch (error: any) {
    if (error?.code === "ENOENT") return [];
    throw error;
  }
}

export class LocalStorageProvider implements StorageProvider {
  readonly kind = "local" as const;
  private baseDir: string;
  private publicUrlPrefix: string;

  constructor(baseDir: string = "./storage/uploads", publicUrlPrefix: string = "/api/storage") {
    this.baseDir = path.resolve(baseDir);
    this.publicUrlPrefix = publicUrlPrefix;
  }

  private getFilePath(storageKey: string): string {
    const safeKey = path.normalize(storageKey).replace(/^(\.\.(\/|\\|$))+/, "");
    return path.join(this.baseDir, safeKey);
  }

  async put(storageKey: string, data: Buffer | Uint8Array | string, contentType?: string): Promise<{ storageKey: string; size: number }> {
    const filePath = this.getFilePath(storageKey);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
    await fs.writeFile(filePath, buffer);
    return { storageKey, size: buffer.length };
  }

  async putFile(storageKey: string, sourcePath: string, _contentType?: string): Promise<StoredFileInfo> {
    const filePath = this.getFilePath(storageKey);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.copyFile(sourcePath, filePath);
    return { storageKey, size: (await fs.stat(filePath)).size };
  }

  /** A second key for the same file: a hard link (no extra space; removing one key keeps the other), else a copy. */
  async link(fromKey: string, toKey: string): Promise<void> {
    const from = this.getFilePath(fromKey);
    const to = this.getFilePath(toKey);
    await fs.mkdir(path.dirname(to), { recursive: true });
    try {
      await fs.link(from, to);
    } catch (error: any) {
      if (error?.code === "EEXIST") return;
      await fs.copyFile(from, to);
    }
  }

  async getStream(storageKey: string, range?: StorageByteRange): Promise<StoredFileStream> {
    const filePath = this.getFilePath(storageKey);
    const stats = await fs.stat(filePath);
    return {
      body: Readable.toWeb(createReadStream(filePath, range)) as ReadableStream<Uint8Array>,
      size: range ? Math.max(0, Math.min(range.end + 1, stats.size) - range.start) : stats.size,
    };
  }

  async get(storageKey: string): Promise<Buffer> {
    const filePath = this.getFilePath(storageKey);
    return await fs.readFile(filePath);
  }

  async delete(storageKey: string): Promise<void> {
    const filePath = this.getFilePath(storageKey);
    try {
      await fs.unlink(filePath);
    } catch (error: any) {
      if (error?.code !== "ENOENT") throw error;
    }
  }

  getUrl(storageKey: string): string {
    return `${this.publicUrlPrefix}/${storageKey}`;
  }

  async exists(storageKey: string): Promise<boolean> {
    try {
      const filePath = this.getFilePath(storageKey);
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  async getSize(storageKey: string): Promise<number> {
    const stats = await fs.stat(this.getFilePath(storageKey));
    return stats.size;
  }

  async list(prefix: string): Promise<StoredFileInfo[]> {
    const files: StoredFileInfo[] = [];
    const clean = prefix.replace(/\/+$/, "");
    await collectFiles(this.getFilePath(clean), clean, files);
    return files;
  }

  async deletePrefix(prefix: string): Promise<void> {
    const clean = prefix.replace(/\/+$/, "");
    if (!clean) throw new Error("deletePrefix needs a prefix");
    await fs.rm(this.getFilePath(clean), { recursive: true, force: true });
  }

  copy(fromKey: string, toKey: string): Promise<void> {
    return this.link(fromKey, toKey);
  }

  async listRenderedFiles(): Promise<StoredFileInfo[]> {
    const files: StoredFileInfo[] = [];
    await collectFiles(path.join(this.baseDir, "renders"), "renders", files);

    const contentRoot = path.join(this.baseDir, "content");
    for (const content of await listDirectories(contentRoot)) {
      const outputsRoot = path.join(contentRoot, content.name, "outputs");
      for (const output of await listDirectories(outputsRoot)) {
        for (const renderType of ["carousel", "video"]) {
          await collectFiles(
            path.join(outputsRoot, output.name, renderType),
            path.posix.join("content", content.name, "outputs", output.name, renderType),
            files,
          );
        }
      }
    }

    return files;
  }

  getBaseDir(): string {
    return this.baseDir;
  }

  getAbsoluteFilePath(storageKey: string): string {
    return this.getFilePath(storageKey);
  }
}

export class S3StorageProvider implements StorageProvider {
  readonly kind = "s3" as const;
  private client: S3Client;
  private bucket: string;
  private publicUrlBase?: string;

  constructor(options: {
    endpoint?: string;
    region?: string;
    accessKeyId: string;
    secretAccessKey: string;
    bucket: string;
    publicUrlBase?: string;
    forcePathStyle?: boolean;
  }) {
    this.bucket = options.bucket;
    this.publicUrlBase = options.publicUrlBase;
    this.client = new S3Client({
      endpoint: options.endpoint,
      region: options.region || "auto",
      credentials: {
        accessKeyId: options.accessKeyId,
        secretAccessKey: options.secretAccessKey,
      },
      forcePathStyle: options.forcePathStyle ?? true,
      // Cloudflare R2 and MinIO: checksums only where the API needs them (newer SDKs add them to every request).
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }

  async list(prefix: string): Promise<StoredFileInfo[]> {
    const files: StoredFileInfo[] = [];
    let token: string | undefined;
    do {
      const page = await this.client.send(new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }));
      for (const item of page.Contents || []) if (item.Key) files.push({ storageKey: item.Key, size: Number(item.Size || 0), modifiedAt: item.LastModified?.getTime() });
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return files;
  }

  async deletePrefix(prefix: string): Promise<void> {
    const clean = prefix.replace(/\/+$/, "");
    if (!clean) throw new Error("deletePrefix needs a prefix");
    const keys = (await this.list(`${clean}/`)).map((file) => file.storageKey);
    for (let i = 0; i < keys.length; i += 1000) {
      await this.client.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true } }));
    }
  }

  async copy(fromKey: string, toKey: string): Promise<void> {
    await this.client.send(new CopyObjectCommand({ Bucket: this.bucket, Key: toKey, CopySource: `${this.bucket}/${fromKey.split("/").map(encodeURIComponent).join("/")}` }));
  }

  /** Rendered files (renders/, content/<id>/outputs/<id>/{carousel,video}/), for Bersihkan file render. */
  async listRenderedFiles(): Promise<StoredFileInfo[]> {
    const all = [...await this.list("renders/"), ...await this.list("content/")];
    return all.filter((file) => file.storageKey.startsWith("renders/") || /^content\/[^/]+\/outputs\/[^/]+\/(carousel|video)\//.test(file.storageKey));
  }

  /** A connection check for the settings page: write, read back and delete a small file. */
  async check(): Promise<void> {
    const key = `.ngomten-check/${Date.now()}.txt`;
    await this.put(key, "ngomten", "text/plain");
    const back = (await this.get(key)).toString("utf8");
    await this.delete(key);
    if (back !== "ngomten") throw new Error("File uji terbaca berbeda.");
  }

  async put(storageKey: string, data: Buffer | Uint8Array | string, contentType?: string): Promise<{ storageKey: string; size: number }> {
    const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        Body: buffer,
        ContentType: contentType || "application/octet-stream",
      })
    );
    return { storageKey, size: buffer.length };
  }

  async putFile(storageKey: string, filePath: string, contentType?: string): Promise<StoredFileInfo> {
    const { size } = await fs.stat(filePath);
    const body = createReadStream(filePath);
    try {
      await this.client.send(new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        Body: body,
        ContentLength: size,
        ContentType: contentType || "application/octet-stream",
      }));
      return { storageKey, size };
    } finally {
      body.destroy();
    }
  }

  async getStream(storageKey: string, range?: StorageByteRange): Promise<StoredFileStream> {
    const response = await this.client.send(new GetObjectCommand({
      Bucket: this.bucket,
      Key: storageKey,
      ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {}),
    }));
    if (!response.Body) throw new Error(`Storage object ${storageKey} has no body`);
    return {
      body: response.Body.transformToWebStream() as ReadableStream<Uint8Array>,
      size: Number(response.ContentLength || 0),
      contentType: response.ContentType,
    };
  }

  async get(storageKey: string): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      })
    );
    const stream = response.Body as NodeJS.ReadableStream;
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }

  async delete(storageKey: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
      })
    );
  }

  getUrl(storageKey: string): string {
    if (this.publicUrlBase) {
      return `${this.publicUrlBase.replace(/\/$/, "")}/${storageKey}`;
    }
    return `/api/storage/${storageKey}`;
  }

  async exists(storageKey: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
        })
      );
      return true;
    } catch (error: any) {
      if (isNotFound(error)) return false;
      throw error;
    }
  }

  async getSize(storageKey: string): Promise<number> {
    const response = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: storageKey }));
    return Number(response.ContentLength || 0);
  }
}

// Storage Path Helpers (Section 11)
export const StoragePath = {
  sourceMedia(contentId: string, filename: string): string {
    return `content/${contentId}/source/${filename}`;
  },
  asset(contentId: string, filename: string): string {
    return `content/${contentId}/assets/${filename}`;
  },
  normalizedMedia(contentId: string, filename: string): string {
    return `content/${contentId}/normalized/${filename}`;
  },
  carouselSlide(contentId: string, outputId: string, slideNumber: number, ext: string = "png"): string {
    const pad = String(slideNumber).padStart(2, "0");
    return `content/${contentId}/outputs/${outputId}/carousel/slide-${pad}.${ext}`;
  },
  videoOutput(contentId: string, outputId: string, version: number = 1, ext: string = "mp4"): string {
    return `content/${contentId}/outputs/${outputId}/video/render-v${version}.${ext}`;
  },
  thumbnail(contentId: string, filename: string): string {
    return `content/${contentId}/thumbnails/${filename}`;
  },
  /** The audio peaks of a source video (the editor's timeline), computed once per asset. */
  waveform(contentId: string, assetId: string): string {
    return `content/${contentId}/waveforms/${assetId}.json`;
  },
};

// Singleton factory
let defaultStorageProvider: StorageProvider | null = null;

/**
 * Stores an existing file under another key (Daur ulang gives a copied content its own keys, so
 * deleting either content never removes the other's media): a hard link on local storage.
 */
export async function copyStoredFile(storage: StorageProvider, fromKey: string, toKey: string): Promise<void> {
  await storage.copy(fromKey, toKey);
}

/** A missing object (S3 404 / NoSuchKey) or file (ENOENT). */
export function isNotFound(error: any): boolean {
  return error?.code === "ENOENT" || error?.name === "NoSuchKey" || error?.name === "NotFound" || error?.$metadata?.httpStatusCode === 404;
}

/**
 * Two stores, one in charge: new files go to `primary`; a file it does not have is read from
 * `secondary`. With a bucket in charge the server's disk is behind it, so turning a bucket on never
 * breaks the files stored before (Pindahkan file lama copies them over at its own pace); back on
 * the disk, the bucket stays behind it so nothing stored there goes missing. Deleting removes both.
 */
export class FallbackStorage implements StorageProvider {
  constructor(readonly primary: StorageProvider, readonly secondary: StorageProvider) {}
  get kind() { return this.primary.kind; }
  /** The server's disk among the two. */
  get local(): LocalStorageProvider | null {
    return this.primary instanceof LocalStorageProvider ? this.primary : this.secondary instanceof LocalStorageProvider ? this.secondary : null;
  }
  /** The bucket among the two. */
  get bucket(): S3StorageProvider | null {
    return this.primary instanceof S3StorageProvider ? this.primary : this.secondary instanceof S3StorageProvider ? this.secondary : null;
  }

  private async read<T>(key: string, fromPrimary: () => Promise<T>, fromSecondary: () => Promise<T>): Promise<T> {
    try {
      return await fromPrimary();
    } catch (error) {
      if (!isNotFound(error) || !(await this.secondary.exists(key).catch(() => false))) throw error;
      return fromSecondary();
    }
  }

  put(key: string, data: Buffer | Uint8Array | string, contentType?: string) { return this.primary.put(key, data, contentType); }
  putFile(key: string, filePath: string, contentType?: string) { return this.primary.putFile(key, filePath, contentType); }
  get(key: string) { return this.read(key, () => this.primary.get(key), () => this.secondary.get(key)); }
  getStream(key: string, range?: StorageByteRange) { return this.read(key, () => this.primary.getStream(key, range), () => this.secondary.getStream(key, range)); }
  getSize(key: string) { return this.read(key, () => this.primary.getSize(key), () => this.secondary.getSize(key)); }
  async exists(key: string) { return (await this.primary.exists(key)) || (await this.secondary.exists(key).catch(() => false)); }
  async delete(key: string) { await Promise.all([this.primary.delete(key), this.secondary.delete(key).catch(() => undefined)]); }
  getUrl(key: string) { return this.primary.getUrl(key); }
  private merge(first: StoredFileInfo[], second: StoredFileInfo[]) {
    const keys = new Set(first.map((file) => file.storageKey));
    return [...first, ...second.filter((file) => !keys.has(file.storageKey))];
  }
  async list(prefix: string) { return this.merge(await this.primary.list(prefix), await this.secondary.list(prefix).catch(() => [])); }
  async listRenderedFiles() { return this.merge(await this.primary.listRenderedFiles(), await this.secondary.listRenderedFiles().catch(() => [])); }
  async deletePrefix(prefix: string) { await Promise.all([this.primary.deletePrefix(prefix), this.secondary.deletePrefix(prefix).catch(() => undefined)]); }
  async copy(fromKey: string, toKey: string) {
    if (await this.primary.exists(fromKey)) return this.primary.copy(fromKey, toKey);
    await this.primary.put(toKey, await this.secondary.get(fromKey));
  }
}

/**
 * A stored file as a path on this server, for tools that read files (ffprobe, ffmpeg, the social
 * publishing service): the file itself on the disk, else a copy downloaded into the upload
 * folder's .tmp/ (readable by the other services, unlike a private /tmp), removed by `cleanup`.
 */
export async function localCopy(storage: StorageProvider, storageKey: string): Promise<{ path: string; cleanup: () => Promise<void> }> {
  const local = storage instanceof LocalStorageProvider ? storage : storage instanceof FallbackStorage ? storage.local : null;
  if (local && (storage === local || await local.exists(storageKey))) return { path: local.getAbsoluteFilePath(storageKey), cleanup: async () => {} };
  const dir = path.join(path.resolve(localStorageDir()), ".tmp");
  await fs.mkdir(dir, { recursive: true });
  const target = path.join(dir, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${path.basename(storageKey)}`);
  const { body } = await storage.getStream(storageKey);
  const { pipeline } = await import("node:stream/promises");
  const { createWriteStream } = await import("node:fs");
  await pipeline(Readable.fromWeb(body as any), createWriteStream(target));
  return { path: target, cleanup: () => fs.rm(target, { force: true }) };
}

/** The server's upload folder (STORAGE_LOCAL_DIR). */
export const localStorageDir = () => process.env.STORAGE_LOCAL_DIR || "/home/bagas/www/ngomten/storage/uploads";

/** A bucket from saved or .env settings. */
export function s3Provider(settings: S3Settings): S3StorageProvider {
  return new S3StorageProvider({
    endpoint: settings.endpoint || undefined,
    region: settings.region || "auto",
    accessKeyId: settings.accessKeyId,
    secretAccessKey: settings.secretAccessKey,
    bucket: settings.bucket,
    publicUrlBase: settings.publicUrlBase || undefined,
    forcePathStyle: true,
  });
}

/** Bucket settings from .env (STORAGE_DRIVER=s3, minio or r2): they win over the settings page. */
export function envS3Settings(env: Record<string, string | undefined> = process.env): S3Settings | null {
  const driver = env.STORAGE_DRIVER || "local";
  if (driver !== "s3" && driver !== "minio" && driver !== "r2") return null;
  return {
    provider: driver === "r2" ? "r2" : driver === "minio" ? "minio" : "s3",
    endpoint: env.MINIO_ENDPOINT || env.S3_ENDPOINT || "",
    region: env.S3_REGION || "auto",
    bucket: env.MINIO_BUCKET || env.S3_BUCKET || "ngomten",
    accessKeyId: env.MINIO_ACCESS_KEY || env.AWS_ACCESS_KEY_ID || "",
    secretAccessKey: env.MINIO_SECRET_KEY || env.AWS_SECRET_ACCESS_KEY || "",
    publicUrlBase: env.STORAGE_PUBLIC_URL_BASE || "",
  };
}

let providerVersion = "";

/**
 * Where files are stored: the bucket from .env, else the bucket saved on the settings page
 * (Pengaturan → Penyimpanan, storage-settings.json beside the upload folder), else the server's
 * disk. A bucket reads files not yet in it from the disk. A change on the settings page is picked
 * up by every service within a few seconds (the file is checked, not re-read, on each call).
 */
export function getStorageProvider(): StorageProvider {
  const version = storageSettingsVersion();
  if (defaultStorageProvider && version === providerVersion) return defaultStorageProvider;
  providerVersion = version;
  const local = new LocalStorageProvider(localStorageDir());
  const saved = readStorageSettings();
  const fromEnv = envS3Settings();
  if (fromEnv) defaultStorageProvider = new FallbackStorage(s3Provider(fromEnv), local);
  else if (saved?.s3 && saved.driver === "s3") defaultStorageProvider = new FallbackStorage(s3Provider(saved.s3), local);
  // Back on the disk after a bucket was used: the bucket stays readable behind it.
  else if (saved?.s3 && saved.bucketUsed) defaultStorageProvider = new FallbackStorage(local, s3Provider(saved.s3));
  else defaultStorageProvider = local;
  return defaultStorageProvider;
}
