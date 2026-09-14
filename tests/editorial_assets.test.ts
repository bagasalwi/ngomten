import { expect, test } from "bun:test";
import * as assets from "../packages/template-engine/src/editorial-designs";

test("editorial asset resolver accepts owned IDs and legacy owned URLs only", async () => {
  const resolve = (assets as any).resolveEditorialAsset;
  expect(typeof resolve).toBe("function");
  const owned = [{ id: "a1", type: "image", storageKey: "content/one/photo.png" }];
  expect(resolve("a1", owned)?.storageKey).toBe("content/one/photo.png");
  expect(resolve("/api/storage/content/one/photo.png", owned)?.id).toBe("a1");
  expect(() => resolve("other-id", owned)).toThrow();
  expect(() => resolve("https://example.com/private", owned)).toThrow();
  expect(resolve("", owned)).toBeUndefined();
});
