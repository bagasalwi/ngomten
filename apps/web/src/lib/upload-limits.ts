type FileLike = { name: string; type: string; size: number };

/**
 * Upload limits for every upload (editors, /content/new, POST /api/content). Videos may be larger than images.
 * The site sits behind Cloudflare, which refuses request bodies over 100 MB (form overhead
 * included), so a single request stays at 95 MB.
 */
export const EASY_UPLOAD_LIMITS = { files: 10, imageBytes: 20 * 1024 * 1024, videoBytes: 95 * 1024 * 1024, totalBytes: 95 * 1024 * 1024 } as const;

/** The first limit a set of files breaks, as an Indonesian message; null when they fit. */
export function uploadLimitError(files: FileLike[]): string | null {
  if (files.length > EASY_UPLOAD_LIMITS.files) return `Maksimal ${EASY_UPLOAD_LIMITS.files} file sekaligus.`;
  for (const file of files) {
    if (isVideoFile(file) && file.size > EASY_UPLOAD_LIMITS.videoBytes) return "Ukuran video maksimal 95 MB. Potong atau kompres videonya, atau tempel link-nya saja.";
    if (!isVideoFile(file) && file.size > EASY_UPLOAD_LIMITS.imageBytes) return "Ukuran gambar maksimal 20 MB per file. Pilih gambar yang lebih kecil.";
  }
  if (files.reduce((total, file) => total + file.size, 0) > EASY_UPLOAD_LIMITS.totalBytes) return "Total ukuran file maksimal 95 MB.";
  return null;
}

export const isVideoFile = (file: Pick<FileLike, "name" | "type">) => file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name);
export const isImageFile = (file: Pick<FileLike, "name" | "type">) => file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif)$/i.test(file.name);
