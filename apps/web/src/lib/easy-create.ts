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

export const EASY_UPLOAD_LIMITS = { files: 10, fileBytes: 20 * 1024 * 1024, totalBytes: 100 * 1024 * 1024 } as const;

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
    if (files.length > EASY_UPLOAD_LIMITS.files) return { error: `Maksimal ${EASY_UPLOAD_LIMITS.files} file sekaligus.` };
    if (files.some((file) => file.size > EASY_UPLOAD_LIMITS.fileBytes)) return { error: "Ukuran satu file maksimal 20 MB. Pilih file yang lebih kecil, atau tempel link-nya saja." };
    if (files.reduce((total, file) => total + file.size, 0) > EASY_UPLOAD_LIMITS.totalBytes) return { error: "Total ukuran file maksimal 100 MB." };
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
