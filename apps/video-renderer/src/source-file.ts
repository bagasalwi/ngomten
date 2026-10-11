import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import type { StorageProvider } from "@mokusocial/storage";

export async function copyStoredMediaToFile(storage: Pick<StorageProvider, "getStream">, key: string, destination: string): Promise<void> {
  const { body } = await storage.getStream(key);
  await pipeline(body, createWriteStream(destination));
}
