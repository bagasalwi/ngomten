/** Rules of the app's own drop area (FileDrop.svelte). Client-safe, no Svelte. */
const BY_NAME: Array<[string, RegExp]> = [["video/", /\.(mp4|mov|m4v|webm|mkv)$/], ["image/", /\.(jpe?g|png|webp|gif|heic|heif|avif)$/]];

/** The file dialog's own rule for `accept` (an extension, a type, or "image/*"); a dragged file never passed that dialog. */
export function acceptsFile(file: Pick<File, "name" | "type">, accept?: string | null): boolean {
  const rules = (accept || "").toLowerCase().split(",").map((rule) => rule.trim()).filter(Boolean);
  if (!rules.length) return true;
  const name = file.name.toLowerCase();
  // Some systems give a video or HEIC photo no type at all: its name decides then.
  const type = file.type.toLowerCase() || BY_NAME.find(([, pattern]) => pattern.test(name))?.[0] || "";
  return rules.some((rule) => (rule.startsWith(".") ? name.endsWith(rule) : rule.endsWith("/*") ? type.startsWith(rule.slice(0, -1)) : type === rule));
}

const same = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
/** A second choice adds to the first, in order; a file already there is not added again. */
export function mergeFiles(current: File[], added: File[]): File[] {
  return added.reduce((files, file) => (files.some((other) => same(other, file)) ? files : [...files, file]), current);
}

/** Addresses for showing chosen pictures: one per file, given back with clear(). */
export class FilePreviews {
  #urls = new Map<File, string>();
  /** "" for anything that is not a picture. */
  of(file: File | undefined): string {
    if (!file?.type.startsWith("image/")) return "";
    if (!this.#urls.has(file)) this.#urls.set(file, URL.createObjectURL(file));
    return this.#urls.get(file)!;
  }
  clear() {
    for (const url of this.#urls.values()) URL.revokeObjectURL(url);
    this.#urls.clear();
  }
}
