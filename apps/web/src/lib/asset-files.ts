/**
 * One shape for every file on the Aset page: a content's file (source, render, cover) or a
 * Pustaka file. `key` is unique across both ("c:<id>" / "l:<id>").
 */
export interface AssetFile {
  key: string;
  id: string;
  source: "content" | "library";
  name: string;
  type: string;
  role: string;
  sizeBytes: number;
  isStored: boolean;
  createdAt: string | Date;
  url: string;
  thumbnailUrl: string | null;
  width: number | null;
  height: number | null;
  duration: number | null;
  contentId: string | null;
  contentTitle: string | null;
  folder: string | null;
}

const RENDERED = ["render", "cover"];
export const isRenderFile = (file: Pick<AssetFile, "role">) => RENDERED.includes(file.role);

export function fromContentAsset(asset: any): AssetFile {
  const visual = asset.type === "image" || asset.type === "video";
  return {
    key: `c:${asset.id}`, id: asset.id, source: "content", name: asset.originalFilename || asset.id, type: asset.type, role: asset.role,
    sizeBytes: Number(asset.sizeBytes || 0), isStored: Boolean(asset.isStored), createdAt: asset.createdAt,
    url: `/api/storage/${asset.storageKey}`, thumbnailUrl: asset.isStored && visual ? `/api/assets/${asset.id}/thumbnail` : null,
    width: asset.width ?? null, height: asset.height ?? null, duration: asset.duration ?? null,
    contentId: asset.contentId, contentTitle: asset.contentTitle ?? null, folder: null,
  };
}

export function fromLibraryAsset(asset: any): AssetFile {
  return {
    key: `l:${asset.id}`, id: asset.id, source: "library", name: asset.name, type: asset.type, role: "library",
    sizeBytes: Number(asset.sizeBytes || 0), isStored: true, createdAt: asset.createdAt, url: asset.url, thumbnailUrl: asset.thumbnailUrl,
    width: asset.width ?? null, height: asset.height ?? null, duration: asset.duration ?? null, contentId: null, contentTitle: null, folder: asset.folder ?? null,
  };
}

export const roleLabel = (role: string) => (role === "render" ? "Hasil render" : role === "cover" ? "Cover" : role === "source" ? "Sumber" : role === "library" ? "Pustaka" : role === "frame" ? "Frame video" : role === "music" ? "Musik" : role);
export const typeLabel = (type: string) => (type === "image" ? "Gambar" : type === "video" ? "Video" : type === "audio" ? "Audio" : type);

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) { value /= 1024; index += 1; }
  return `${value.toFixed(value >= 10 || index === 0 ? 0 : 1)} ${units[index]}`;
}

export const formatSeconds = (seconds?: number | null) => (seconds ? `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}` : "");
export const formatDay = (value: string | Date) => new Date(value).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
/** "7 Nov": the short day of Tempat sampah's "Dihapus … · terhapus permanen …". */
export const formatShortDay = (value: string | Date) => new Date(value).toLocaleDateString("id-ID", { day: "numeric", month: "short" });

export const downloadHref = (file: Pick<AssetFile, "url" | "name">) => `${file.url}?download=1&filename=${encodeURIComponent(file.name)}`;
