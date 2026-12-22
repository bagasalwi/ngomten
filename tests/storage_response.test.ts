import { expect, test } from "bun:test";
import { storageResponse } from "../apps/web/src/lib/server/storage-response";

test("remote byte ranges request only those bytes and retain HTTP range headers", async () => {
  const requests: unknown[] = [];
  const storage = {
    getSize: async () => 1000,
    getStream: async (_key: string, range: unknown) => {
      requests.push(range);
      return { body: new Blob(["abcd"]).stream(), size: 4 };
    },
  };
  const response = await storageResponse(storage, "clip.mp4", "video/mp4", "bytes=10-13");
  expect(response.status).toBe(206);
  expect(response.headers.get("Content-Range")).toBe("bytes 10-13/1000");
  expect(response.headers.get("Content-Length")).toBe("4");
  expect(await response.text()).toBe("abcd");
  expect(requests).toEqual([{ start: 10, end: 13 }]);
});

test("unsatisfiable ranges never open a remote file stream", async () => {
  const response = await storageResponse({
    getSize: async () => 4,
    getStream: async () => { throw new Error("must not read body"); },
  }, "clip.mp4", "video/mp4", "bytes=4-");
  expect(response.status).toBe(416);
  expect(response.headers.get("Content-Range")).toBe("bytes */4");
});

test("full responses stream bytes and preserve download disposition", async () => {
  const response = await storageResponse({
    getSize: async () => 4,
    getStream: async () => ({ body: new Blob(["abcd"]).stream(), size: 4 }),
  }, "image.png", "image/png", null, { "Content-Disposition": "attachment; filename=image.png" });
  expect(response.status).toBe(200);
  expect(response.headers.get("Content-Type")).toBe("image/png");
  expect(response.headers.get("Content-Disposition")).toBe("attachment; filename=image.png");
  expect(await response.text()).toBe("abcd");
});

test("a reel's music is served in ranges too, so the preview can start it mid-song", async () => {
  const storage = { getSize: async () => 1000, getStream: async () => ({ body: new Blob(["abcd"]).stream(), size: 4 }) };
  const response = await storageResponse(storage, "song.mp3", "audio/mpeg", "bytes=10-13");
  expect(response.status).toBe(206);
  expect(response.headers.get("Content-Range")).toBe("bytes 10-13/1000");
});
