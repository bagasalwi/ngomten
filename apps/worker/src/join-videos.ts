import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { eq } from "drizzle-orm";
import { db, schema } from "@ngomten/database";
import { LocalStorageProvider, type StorageProvider } from "@ngomten/storage";
import { forThisMachine, removeDir, spawnTool, toolPath } from "@ngomten/shared/src/platform";
import type { JoinDeps } from "@ngomten/video-renderer/src/join-videos";
import { probeVideoFile } from "@ngomten/video-renderer/src/probe";

/** Production wiring of joinVideos (Gabung video): storage, the database and ffmpeg. */
export function defaultJoinDeps(storage: StorageProvider): JoinDeps {
  return {
    findAsset: async (id) => (await db.select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, id)).limit(1))[0],
    async materialize(storageKey) {
      if (storage instanceof LocalStorageProvider) return { filePath: storage.getAbsoluteFilePath(storageKey), cleanup: async () => {} };
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ngomten-join-src-"));
      const filePath = path.join(dir, path.basename(storageKey) || "source.mp4");
      const { body } = await storage.getStream(storageKey);
      await pipeline(body, createWriteStream(filePath));
      return { filePath, cleanup: () => removeDir(dir) };
    },
    probe: probeVideoFile,
    run: (args) => new Promise((resolve, reject) => {
      // Somebody waits for it in the editor, but a render goes first.
      const child = spawnTool(toolPath("ffmpeg"), forThisMachine(args), { stdio: ["ignore", "ignore", "pipe"], niceness: 10 });
      let stderr = "";
      child.stderr!.on("data", (chunk) => { stderr = (stderr + chunk).slice(-2000); });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) return resolve();
        console.warn(`[join-videos] ffmpeg exited ${code}: ${stderr.trim().split("\n").slice(-3).join(" | ")}`);
        reject(new Error("Video tidak dapat digabung. Coba unggah ulang salah satu videonya."));
      });
    }),
    putFile: (key, file, mimeType) => storage.putFile(key, file, mimeType),
    insertAsset: (row) => db.insert(schema.mediaAssets).values(row as typeof schema.mediaAssets.$inferInsert),
  };
}
