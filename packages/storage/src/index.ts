import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import path from "node:path";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";

export interface StorageProvider {
  put(storageKey: string, data: Buffer | Uint8Array | string, contentType?: string): Promise<{ storageKey: string; size: number }>;
  putFile(storageKey: string, filePath: string, contentType?: string): Promise<StoredFileInfo>;
  get(storageKey: string): Promise<Buffer>;
  getStream(storageKey: string, range?: StorageByteRange): Promise<StoredFileStream>;
  delete(storageKey: string): Promise<void>;
  getUrl(storageKey: string): string;
  exists(storageKey: string): Promise<boolean>;
  getSize(storageKey: string): Promise<number>;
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
      files.push({ storageKey, size: stats.size });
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
    });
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
    } catch {
      return false;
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
  if (storage instanceof LocalStorageProvider) return storage.link(fromKey, toKey);
  await storage.put(toKey, await storage.get(fromKey));
}

export function getStorageProvider(): StorageProvider {
  if (defaultStorageProvider) return defaultStorageProvider;

  const driver = process.env.STORAGE_DRIVER || "local";
  if (driver === "s3" || driver === "minio" || driver === "r2") {
    defaultStorageProvider = new S3StorageProvider({
      endpoint: process.env.MINIO_ENDPOINT || process.env.S3_ENDPOINT,
      region: process.env.S3_REGION || "auto",
      accessKeyId: process.env.MINIO_ACCESS_KEY || process.env.AWS_ACCESS_KEY_ID || "",
      secretAccessKey: process.env.MINIO_SECRET_KEY || process.env.AWS_SECRET_ACCESS_KEY || "",
      bucket: process.env.MINIO_BUCKET || process.env.S3_BUCKET || "mokusocial",
      publicUrlBase: process.env.STORAGE_PUBLIC_URL_BASE,
      forcePathStyle: true,
    });
  } else {
    defaultStorageProvider = new LocalStorageProvider(process.env.STORAGE_LOCAL_DIR || "/home/bagas/www/mokusocial/storage/uploads");
  }

  return defaultStorageProvider;
}
