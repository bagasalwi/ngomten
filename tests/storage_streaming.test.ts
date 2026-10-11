import { afterEach, expect, test } from "bun:test";
import fs from "node:fs/promises";
import { ReadStream } from "node:fs";
import os from "node:os";
import path from "node:path";
import { LocalStorageProvider, S3StorageProvider } from "../packages/storage/src";

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});
async function fixture() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "storage-stream-test-"));
  dirs.push(dir);
  const source = path.join(dir, "source.mp4");
  await fs.writeFile(source, "0123456789");
  return { dir, source };
}
function s3() {
  return new S3StorageProvider({ accessKeyId: "test", secretAccessKey: "test", bucket: "test" });
}

test("local file upload copies bytes and leaves the caller's file intact", async () => {
  const { dir, source } = await fixture();
  const storage = new LocalStorageProvider(path.join(dir, "uploads"));
  expect(await storage.putFile("video/source.mp4", source, "video/mp4")).toEqual({ storageKey: "video/source.mp4", size: 10 });
  expect(await fs.readFile(source, "utf8")).toBe("0123456789");
  await fs.unlink(source);
  expect((await storage.get("video/source.mp4")).toString()).toBe("0123456789");
});

test("local streaming reads return the requested byte range", async () => {
  const { dir, source } = await fixture();
  const storage = new LocalStorageProvider(dir);
  const result = await storage.getStream("source.mp4", { start: 2, end: 5 });
  expect(result.size).toBe(4);
  expect(await new Response(result.body).text()).toBe("2345");
});

test("S3 file upload supplies a file stream and its byte length", async () => {
  const { source } = await fixture();
  const storage = s3();
  let uploaded = "";
  (storage as any).client.send = async (command: any) => {
    expect(command.input.Body).toBeInstanceOf(ReadStream);
    expect(command.input.ContentLength).toBe(10);
    expect(command.input.ContentType).toBe("video/mp4");
    for await (const chunk of command.input.Body) uploaded += chunk.toString();
    return {};
  };
  expect(await storage.putFile("video.mp4", source, "video/mp4")).toEqual({ storageKey: "video.mp4", size: 10 });
  expect(uploaded).toBe("0123456789");
});

test("S3 file upload closes its input stream when upload fails", async () => {
  const { source } = await fixture();
  const storage = s3();
  let body: any;
  (storage as any).client.send = async (command: any) => {
    body = command.input.Body;
    throw new Error("upload failed");
  };
  await expect(storage.putFile("video.mp4", source)).rejects.toThrow("upload failed");
  expect(body.destroyed).toBe(true);
});

test("S3 streaming reads forward ranges without collecting the object", async () => {
  const storage = s3();
  let requestedRange: string | undefined;
  (storage as any).client.send = async (command: any) => {
    requestedRange = command.input.Range;
    return { Body: { transformToWebStream: () => new Blob(["2345"]).stream() }, ContentLength: 4, ContentType: "video/mp4" };
  };
  const result = await storage.getStream("video.mp4", { start: 2, end: 5 });
  expect(requestedRange).toBe("bytes=2-5");
  expect(result.size).toBe(4);
  expect(result.contentType).toBe("video/mp4");
  expect(await new Response(result.body).text()).toBe("2345");
});
