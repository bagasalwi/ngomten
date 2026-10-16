import { db, schema } from "@mokusocial/database";
import { inArray } from "drizzle-orm";

export interface ThumbnailCandidate {
  id: string;
  contentId: string;
  role: string;
  type: string;
  position?: number | null;
  renderId?: string | null;
  createdAt: Date | string;
}

/** Lower is better: the finished look first, then what the content started from. */
function rank(asset: ThumbnailCandidate): number {
  if (asset.role === "cover") return 0;
  if (asset.role === "render" && asset.type === "image") return 1;
  if (asset.role === "source" && asset.type === "image") return 2;
  if (asset.role === "source" && asset.type === "video") return 3;
  return 99;
}

const time = (value: Date | string) => new Date(value).getTime() || 0;

/**
 * One asset per content for its list thumbnail. Covers and renders: the newest (first slide of a
 * carousel). Sources: the first one added.
 */
export function pickThumbnails(assets: ThumbnailCandidate[]): Map<string, string> {
  const best = new Map<string, ThumbnailCandidate>();
  for (const asset of assets) {
    const r = rank(asset);
    if (r === 99) continue;
    const current = best.get(asset.contentId);
    if (!current || r < rank(current)) { best.set(asset.contentId, asset); continue; }
    if (r !== rank(current)) continue;
    let better: boolean;
    if (r === 1 && asset.renderId && asset.renderId === current.renderId) better = (asset.position ?? 0) < (current.position ?? 0); // first slide of one render
    else if (r <= 1) better = time(asset.createdAt) > time(current.createdAt); // newest finished look
    else better = time(asset.createdAt) < time(current.createdAt); // first source
    if (better) best.set(asset.contentId, asset);
  }
  return new Map([...best].map(([contentId, asset]) => [contentId, asset.id]));
}

/** Thumbnail asset id per content id, for a page of the content list. */
export async function thumbnailAssetIds(contentIds: string[]): Promise<Map<string, string>> {
  if (!contentIds.length) return new Map();
  const assets = await db.select({
    id: schema.mediaAssets.id,
    contentId: schema.mediaAssets.contentId,
    role: schema.mediaAssets.role,
    type: schema.mediaAssets.type,
    position: schema.mediaAssets.position,
    renderId: schema.mediaAssets.renderId,
    createdAt: schema.mediaAssets.createdAt,
  }).from(schema.mediaAssets).where(inArray(schema.mediaAssets.contentId, contentIds));
  return pickThumbnails(assets);
}
