import { expect, test } from "bun:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sha256File } from "../apps/worker/src/media-file";

test("file hashing preserves source deduplication without loading the whole file", async () => {
  const directory = await mkdtemp(join(tmpdir(), "mokusocial-hash-"));
  try {
    const file = join(directory, "source");
    await writeFile(file, "abc");
    expect(await sha256File(file)).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    await expect(sha256File(join(directory, "missing"))).rejects.toThrow();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
