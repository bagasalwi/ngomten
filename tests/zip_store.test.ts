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
