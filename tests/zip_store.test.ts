import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, zipStore } from "../apps/web/src/lib/server/zip";
import { fileStem } from "../apps/web/src/lib/server/render-downloads";

test("crc32 matches the standard check value", () => {
  expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
});

test("a stored ZIP of slides opens with unzip, names and bytes intact", async () => {
  const slides = [1, 2, 3].map((n) => ({ name: `Carousel Ichigo × Uryu ${String(n).padStart(2, "0")}.png`, data: new Uint8Array(Array.from({ length: 1000 * n }, (_, i) => (i * n) % 256)) }));
  const dir = await mkdtemp(join(tmpdir(), "zip-store-"));
  const file = join(dir, "slides.zip");
  await writeFile(file, zipStore(slides));
  const check = Bun.spawnSync(["unzip", "-t", file]);
  expect(check.exitCode).toBe(0);
  const list = Bun.spawnSync(["unzip", "-Z1", file]).stdout.toString().trim().split("\n");
  expect(list).toEqual(slides.map((slide) => slide.name));
  const second = Bun.spawnSync(["unzip", "-p", file, slides[1].name]).stdout;
  expect(Buffer.compare(Buffer.from(second), Buffer.from(slides[1].data))).toBe(0);
});

test("download names are safe file stems", () => {
  expect(fileStem('Reels: "Ichigo/Uryu".mp4', "x")).toBe("Reels Ichigo Uryu");
  expect(fileStem("  ...  ", "video-out_1")).toBe("video-out_1");
});

test("a streamed ZIP (data descriptors) opens with unzip, folders and bytes intact", async () => {
  const { zipStream } = await import("../apps/web/src/lib/server/zip");
  const files = [
    { name: "Ichigo × Uryu/Classic White Reel.mp4", data: new Uint8Array(200_000).map((_, i) => (i * 7) % 256) },
    { name: "Ichigo × Uryu/Carousel 01.png", data: new Uint8Array(5000).map((_, i) => i % 13) },
    { name: "Spider-Man/Reel.mp4", data: new Uint8Array(0) },
  ];
  // Each file arrives in several chunks, like a storage stream.
  const stream = zipStream(files.map((file) => ({ name: file.name, open: async () => new ReadableStream<Uint8Array>({
    start(controller) { for (let i = 0; i < file.data.length; i += 65536) controller.enqueue(file.data.slice(i, i + 65536)); controller.close(); },
  }) })));
  const dir = await mkdtemp(join(tmpdir(), "zip-stream-"));
  const path = join(dir, "bulk.zip");
  await writeFile(path, new Uint8Array(await new Response(stream).arrayBuffer()));
  expect(Bun.spawnSync(["unzip", "-t", path]).exitCode).toBe(0);
  expect(Bun.spawnSync(["unzip", "-Z1", path]).stdout.toString().trim().split("\n")).toEqual(files.map((file) => file.name));
  const first = Bun.spawnSync(["unzip", "-p", path, files[0].name]).stdout;
  expect(Buffer.compare(Buffer.from(first), Buffer.from(files[0].data))).toBe(0);
});
