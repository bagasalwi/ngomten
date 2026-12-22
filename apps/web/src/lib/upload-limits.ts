type FileLike = { name: string; type: string; size: number };

/**
 * Upload limits for every upload (editors, /content/new, POST /api/content). Videos may be larger than images.
 * The site sits behind Cloudflare, which refuses request bodies over 100 MB (form overhead
 * included), so a single request stays at 95 MB.
 */
export const EASY_UPLOAD_LIMITS = { files: 10, imageBytes: 20 * 1024 * 1024, videoBytes: 95 * 1024 * 1024, totalBytes: 95 * 1024 * 1024 } as const;

/**
 * Files sent in pieces first (lib/upload, POST/PUT /api/uploads) may be larger: /content/new takes videos up to 300 MB that way.
 * The server still reads a source video into memory once, hence 300 MB rather than more.
 */
export const PIECED_UPLOAD_LIMITS = { ...EASY_UPLOAD_LIMITS, videoBytes: 300 * 1024 * 1024, totalBytes: 300 * 1024 * 1024 } as const;

/** Background music for a reel (Audio in the Reels editor). */
export const AUDIO_UPLOAD_BYTES = 40 * 1024 * 1024;

const mb = (bytes: number) => Math.round(bytes / 1024 / 1024);

/** The first limit a set of files breaks, as an Indonesian message; null when they fit. */
export function uploadLimitError(files: FileLike[], limits: { files: number; imageBytes: number; videoBytes: number; totalBytes: number } = EASY_UPLOAD_LIMITS): string | null {
  if (files.length > limits.files) return `Maksimal ${limits.files} file sekaligus.`;
  for (const file of files) {
    if (isAudioFile(file)) { if (file.size > AUDIO_UPLOAD_BYTES) return `Ukuran file audio maksimal ${mb(AUDIO_UPLOAD_BYTES)} MB.`; continue; }
    if (isVideoFile(file) && file.size > limits.videoBytes) return `Ukuran video maksimal ${mb(limits.videoBytes)} MB. Potong atau kompres videonya, atau tempel link-nya saja.`;
    if (!isVideoFile(file) && file.size > limits.imageBytes) return `Ukuran gambar maksimal ${mb(limits.imageBytes)} MB per file. Pilih gambar yang lebih kecil.`;
  }
  if (files.reduce((total, file) => total + file.size, 0) > limits.totalBytes) return `Total ukuran file maksimal ${mb(limits.totalBytes)} MB.`;
  return null;
}

export const isVideoFile = (file: Pick<FileLike, "name" | "type">) => file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name);
export const isAudioFile = (file: Pick<FileLike, "name" | "type">) => file.type.startsWith("audio/") || /\.(mp3|m4a|aac|wav|ogg|flac)$/i.test(file.name);
export const isImageFile = (file: Pick<FileLike, "name" | "type">) => file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif)$/i.test(file.name);
