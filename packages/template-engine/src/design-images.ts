/**
 * Gambar tetap: a picture that belongs to the design itself (a sticker, an ornament, an old design
 * brought over from Canva or Figma), the same in every content that uses the design. The layer
 * stores the file's storage key, which says where the file is, so a document can load it without
 * asking anyone: "design-images/<workspace id>/<32 hex of the file's digest>.<ext>".
 *
 * The file is a copy of its own (taken from Pustaka or an upload), so emptying Pustaka never breaks
 * a design. The app serves it at `/api/storage/<key>`; the render browsers serve every storage key
 * at their asset origin (`routeRenderAssets`), which is the `fontOrigin` they already pass.
 */
export const DESIGN_IMAGE_PREFIX = "design-images/";
export const DESIGN_IMAGE_EXTS = ["png", "jpg", "jpeg", "webp"] as const;
export type DesignImageExt = (typeof DESIGN_IMAGE_EXTS)[number];
export const DESIGN_IMAGE_ACCEPT = "image/png,image/jpeg,image/webp";

const KEY = /^design-images\/[a-z0-9_]{3,64}\/[a-f0-9]{32}\.(?:png|jpe?g|webp)$/;

/** Only keys of this shape are drawn: a layer can never point at another file in storage. */
export const isDesignImageKey = (value: unknown): value is string => typeof value === "string" && KEY.test(value);
export const designImageKey = (workspaceId: string, digest: string, ext: DesignImageExt) => `${DESIGN_IMAGE_PREFIX}${workspaceId}/${digest.slice(0, 32).toLowerCase()}.${ext}`;
/** Where a document loads the file: the app's storage route, or `origin` (a render browser's asset origin). */
export const designImageUrl = (key: string, origin = "") => (origin ? `${origin}/${key}` : `/api/storage/${key}`);
