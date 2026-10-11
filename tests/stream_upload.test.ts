import { expect, test } from "bun:test";
import { readFile, access } from "node:fs/promises";
import { receiveUpload, UploadSizeError } from "../apps/web/src/lib/server/stream-upload";

test("streamed upload records checksum and bounded signature, then cleans up", async () => {
  const result = await receiveUpload(new Blob(["abc"]).stream(), 3);
  try {
    expect(result.size).toBe(3);
    expect(result.sha256).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(await readFile(result.filePath, "utf8")).toBe("abc");
    expect(new TextDecoder().decode(result.signature)).toBe("abc");
  } finally { await result.cleanup(); }
  await expect(access(result.filePath)).rejects.toThrow();
});

test("streamed upload rejects oversized bodies even without Content-Length", async () => {
  await expect(receiveUpload(new Blob(["abcd"]).stream(), 3)).rejects.toBeInstanceOf(UploadSizeError);
});

test("empty and interrupted upload streams fail instead of producing an artifact", async () => {
  await expect(receiveUpload(new Blob([]).stream(), 3)).rejects.toBeInstanceOf(UploadSizeError);
  await expect(receiveUpload(new ReadableStream({ start(controller) { controller.error(new Error("interrupted")); } }), 3)).rejects.toThrow("interrupted");
});
