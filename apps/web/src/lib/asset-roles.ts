/** Media asset roles produced by a render: the files themselves and a video's cover image. */
export const RENDERED_ASSET_ROLES = ["render", "cover"] as const;

export function isRenderedRole(role: string | null | undefined): boolean {
  return (RENDERED_ASSET_ROLES as readonly string[]).includes(role || "");
}
