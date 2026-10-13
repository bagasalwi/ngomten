import { DEFAULT_OUTPUT_TEMPLATE, templatesForFormat, type OutputFormat, type WorkspaceTemplateChoice } from "./output-formats";

/**
 * Easy creation on /content/new: a link or files decide the format, the workspace's enabled
 * templates for that format are the choices, and the most used one is pre-selected.
 */
export type EasySource =
  | { format: OutputFormat; error?: undefined }
  | { format?: undefined; error: string }
  | { format?: undefined; error?: undefined };

type FileLike = { name: string; type: string; size: number };

/**
 * Upload limits shared by the easy flow and POST /api/content. Videos may be larger than images.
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

export function isHttpLink(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** What the source makes: a link or one video → a reel, one image → a single image, 2+ images → a carousel. */
export function easySourceFormat(link: string, files: FileLike[]): EasySource {
  if (files.length > 0) {
    const limitError = uploadLimitError(files);
    if (limitError) return { error: limitError };
    const videos = files.filter(isVideoFile).length;
    const images = files.filter(isImageFile).length;
    if (videos === 1 && files.length === 1) return { format: "video" };
    if (images === files.length) return { format: images === 1 ? "single" : "carousel" };
    if (videos > 0) return { error: "Pilih satu video saja, atau beberapa gambar tanpa video." };
    return { error: "File ini belum didukung. Pilih video (MP4, MOV, WebM) atau gambar (JPG, PNG, WebP)." };
  }
  const trimmed = link.trim();
  if (!trimmed) return {};
  if (!isHttpLink(trimmed)) return { error: "Link belum lengkap. Salin alamat lengkap yang diawali https://." };
  return { format: "video" };
}

export const EASY_FORMAT_LABEL: Record<OutputFormat, string> = { video: "Reels / video", single: "Gambar tunggal", carousel: "Carousel" };

/** The workspace's enabled templates for a format, in its order and under its names. */
export function easyTemplateChoices(format: OutputFormat | undefined, workspaceTemplates: WorkspaceTemplateChoice[]): Array<{ id: string; name: string }> {
  return format ? templatesForFormat(format, workspaceTemplates) : [];
}

/** Most used in this workspace first, then the format's default template, then the first choice. */
export function pickEasyTemplate(choices: Array<{ id: string }>, format: OutputFormat | undefined, uses: Record<string, number> = {}): string | undefined {
  if (!format || choices.length === 0) return undefined;
  const top = Math.max(0, ...choices.map((choice) => uses[choice.id] || 0));
  if (top > 0) return choices.find((choice) => (uses[choice.id] || 0) === top)!.id;
  return choices.find((choice) => choice.id === DEFAULT_OUTPUT_TEMPLATE[format])?.id ?? choices[0].id;
}
