import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  FallbackStorage, LocalStorageProvider, getStorageProvider, localCopy, publicS3Settings, readStorageSettings,
  validateS3Settings, writeStorageSettings, type S3Settings,
} from "../packages/storage/src";

/** Storage settings saved from Pengaturan → Penyimpanan, and the fallback between two stores. */
const dirs: string[] = [];
const env = { ...process.env };
afterEach(async () => {
  process.env = { ...env };
  await Promise.all(dirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

async function temp(name: string) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), `ngomten-${name}-`));
  dirs.push(dir);
  return dir;
}

const R2: S3Settings = {
  provider: "r2", endpoint: "https://0123abcd.r2.cloudflarestorage.com", region: "auto", bucket: "ngomten-media",
  accessKeyId: "AKIAEXAMPLE1234", secretAccessKey: "super-secret-value", publicUrlBase: "",
};

describe("storage settings file", () => {
  beforeEach(async () => {
    const root = await temp("settings");
    process.env.STORAGE_LOCAL_DIR = path.join(root, "uploads");
    process.env.STORAGE_SECRETS_KEY = Buffer.alloc(32, 7).toString("base64");
    delete process.env.STORAGE_DRIVER;
  });

  it("keeps the secret encrypted on disk and readable to the server", async () => {
    writeStorageSettings({ driver: "s3", s3: R2 });
    const file = path.join(path.dirname(process.env.STORAGE_LOCAL_DIR!), "storage-settings.json");
    const raw = await fs.readFile(file, "utf8");
    expect(raw).not.toContain("super-secret-value");
    expect((await fs.stat(file)).mode & 0o777).toBe(0o600);
    const back = readStorageSettings();
    expect(back?.driver).toBe("s3");
    expect(back?.s3?.secretAccessKey).toBe("super-secret-value");
    expect(back?.bucketUsed).toBe(true);
  });

  it("refuses to save a secret without a secrets key", () => {
    delete process.env.STORAGE_SECRETS_KEY;
    delete process.env.SOCIAL_SECRETS_KEY;
    expect(() => writeStorageSettings({ driver: "s3", s3: R2 })).toThrow(/STORAGE_SECRETS_KEY/);
  });

  it("never shows the secret, and only the ends of the access key", () => {
    const shown = publicS3Settings(R2)!;
    expect(JSON.stringify(shown)).not.toContain("super-secret-value");
    expect(shown.accessKeyId).toBe("AKIA…1234");
    expect(shown.hasSecret).toBe(true);
  });

  it("checks bucket settings before trying them", () => {
    expect(validateS3Settings({ ...R2, bucket: "Bad_Name" })).toMatch(/huruf kecil/);
    expect(validateS3Settings({ ...R2, endpoint: "" })).toMatch(/endpoint/);
    expect(validateS3Settings({ ...R2, provider: "s3", endpoint: "" })).toBeNull();
    expect(validateS3Settings({ ...R2, secretAccessKey: "" })).toMatch(/Secret/);
    expect(validateS3Settings(R2)).toBeNull();
  });

  it("puts the saved bucket in charge, with the disk behind it, and the disk back in charge after", () => {
    writeStorageSettings({ driver: "s3", s3: R2 });
    const withBucket = getStorageProvider();
    expect(withBucket).toBeInstanceOf(FallbackStorage);
    expect(withBucket.kind).toBe("s3");
    writeStorageSettings({ driver: "local", s3: R2, bucketUsed: true });
    const back = getStorageProvider();
    expect(back).toBeInstanceOf(FallbackStorage);
    expect(back.kind).toBe("local");
  });
});

describe("FallbackStorage", () => {
  async function pair() {
    const primary = new LocalStorageProvider(await temp("primary"));
    const secondary = new LocalStorageProvider(await temp("secondary"));
    return { primary, secondary, storage: new FallbackStorage(primary, secondary) };
  }

  it("writes to the store in charge and reads the other for files only it has", async () => {
    const { primary, secondary, storage } = await pair();
    await secondary.put("content/c1/source/old.txt", "old");
    await storage.put("content/c1/source/new.txt", "new");
    expect(await primary.exists("content/c1/source/new.txt")).toBe(true);
    expect(await secondary.exists("content/c1/source/new.txt")).toBe(false);
    expect((await storage.get("content/c1/source/old.txt")).toString()).toBe("old");
    expect(await storage.getSize("content/c1/source/old.txt")).toBe(3);
    await expect(storage.get("content/c1/source/none.txt")).rejects.toBeDefined();
  });

  it("lists both, deletes from both, and copies a file the other store holds", async () => {
    const { primary, secondary, storage } = await pair();
    await secondary.put("content/c1/assets/a.png", "a");
    await primary.put("content/c1/assets/b.png", "bb");
    expect((await storage.list("content/c1")).map((file) => file.storageKey).sort()).toEqual(["content/c1/assets/a.png", "content/c1/assets/b.png"]);
    await storage.copy("content/c1/assets/a.png", "content/c2/assets/a.png");
    expect((await primary.get("content/c2/assets/a.png")).toString()).toBe("a");
    await storage.deletePrefix("content/c1");
    expect(await primary.exists("content/c1/assets/b.png")).toBe(false);
    expect(await secondary.exists("content/c1/assets/a.png")).toBe(false);
  });

  it("gives tools a path: the disk's own file, else a temporary copy", async () => {
    const { primary, secondary, storage } = await pair();
    process.env.STORAGE_LOCAL_DIR = secondary.getBaseDir();
    await primary.put("content/c1/source/clip.mp4", "video");
    await secondary.put("content/c1/source/old.mp4", "old");
    // primary is also a disk here, so its file is used where it lies.
    const direct = await localCopy(storage, "content/c1/source/clip.mp4");
    expect(direct.path).toBe(primary.getAbsoluteFilePath("content/c1/source/clip.mp4"));
    // A file the disk in charge does not have: downloaded into the upload folder's .tmp/, removed after.
    const copied = await localCopy(new FallbackStorage(new EmptyStore(), secondary), "content/c1/source/old.mp4");
    expect(copied.path.startsWith(path.join(secondary.getBaseDir(), ".tmp"))).toBe(true);
    expect(await fs.readFile(copied.path, "utf8")).toBe("old");
    await copied.cleanup();
    expect(await fs.stat(copied.path).catch(() => null)).toBeNull();
  });
});

/** A store that holds nothing (a bucket the files were never copied to). */
class EmptyStore extends LocalStorageProvider {
  constructor() { super(path.join(os.tmpdir(), "ngomten-empty-never-created")); }
}
