import { expect, test } from "bun:test";
import { buildImageSourceKey, isSupportedImageBytes } from "../packages/content-engine/src/image-content";
import { buildSourceKey } from "../packages/content-engine/src";

test("single image source keys retain the upload identity", () => {
  const bytes = new Uint8Array([1, 2, 3]);
  expect(buildImageSourceKey([bytes])).toBe(buildSourceKey({ sourceType: "upload", uploadBytes: bytes }));
});

test("image batches are stable and preserve order", () => {
  const first = buildImageSourceKey([new Uint8Array([1]), new Uint8Array([2])]);
  expect(buildImageSourceKey([new Uint8Array([1]), new Uint8Array([2])])).toBe(first);
  expect(buildImageSourceKey([new Uint8Array([2]), new Uint8Array([1])])).not.toBe(first);
});

test("recognizes supported image signatures", () => {
  expect(isSupportedImageBytes(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
  expect(isSupportedImageBytes(new Uint8Array([1, 2, 3]))).toBe(false);
});
test("image intent accepts Spotlight and rejects unknown template IDs", () => {
  const intent = { imageMode: "single" as const, variantId: "classic" as const, sourceAssetIds: ["owned"], imageTemplateId: "tmpl_mokultur_spotlight_images" };
  expect(validateImageDraftIntent(intent)).toBeNull();
  expect(validateImageDraftIntent({ ...intent, imageTemplateId: "unknown" })).not.toBeNull();
});

test("Mokultur News New accepts one to three images only in single mode", () => {
  const base = { imageMode: "single" as const, variantId: "classic" as const, imageTemplateId: "tmpl_mokultur_news_new_images" };
  expect(validateImageDraftIntent({ ...base, sourceAssetIds: ["one"] })).toBeNull();
  expect(validateImageDraftIntent({ ...base, sourceAssetIds: ["one", "two", "three"] })).toBeNull();
  expect(validateImageDraftIntent({ ...base, sourceAssetIds: ["one", "two", "three", "four"] })).toContain("maksimal 3");
  expect(validateImageDraftIntent({ ...base, imageMode: "carousel", sourceAssetIds: ["one"] })).toContain("tidak tersedia");
});
import { validateImageDraftIntent } from "../packages/content-engine/src/image-content";


test("carousel accepts one source image for Classic and News Poster", () => {
  for (const imageTemplateId of ["tmpl_mokultur_white_images", "tmpl_mokultur_news_poster_images"]) {
    expect(validateImageDraftIntent({ imageTemplateId, imageMode: "carousel", variantId: "classic", sourceAssetIds: ["one"] })).toBeNull();
    expect(validateImageDraftIntent({ imageTemplateId, imageMode: "carousel", variantId: "classic", sourceAssetIds: [] })).not.toBeNull();
  }
});
