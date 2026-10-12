import { HIGHLIGHT_ID, IMAGE_DESIGNS, REELS_CARD_ID } from "@mokusocial/template-engine";

/** Output formats a new content can start with ("Buat juga" on /content/new). */
export type OutputFormat = "video" | "carousel" | "single";
export interface OutputRequest { format: OutputFormat; templateId: string }

export const OUTPUT_FORMATS: ReadonlyArray<{ id: OutputFormat; label: string; icon: string; hint: string }> = [
  { id: "video", label: "Reels / video", icon: "film", hint: "9:16 · 1080 × 1920" },
  { id: "carousel", label: "Carousel", icon: "carousel", hint: "4:5 · beberapa halaman" },
  { id: "single", label: "Gambar tunggal", icon: "image", hint: "4:5 · satu gambar" },
];

/** Video templates whose built-in defaults produce a complete reel without extra setup. */
export const VIDEO_OUTPUT_TEMPLATES: ReadonlyArray<{ id: string; name: string }> = [
  { id: "tmpl_mokultur_white_reels", name: "Mokultur Classic White" },
  { id: REELS_CARD_ID, name: "Mokultur Reels Card" },
  { id: "tmpl_pop_culture_spotlight_reels", name: "Pop Culture Spotlight" },
  { id: "tmpl_culture_collage_reels", name: "Culture Collage" },
  { id: "tmpl_mokultur_music_lyrics", name: "Mokultur Music" },
  { id: HIGHLIGHT_ID, name: "Mokultur Highlight" },
];

/** The templates the app already starts each format with (worker reel, upload image default). */
export const DEFAULT_OUTPUT_TEMPLATE: Record<OutputFormat, string> = {
  video: "tmpl_mokultur_white_reels",
  carousel: "tmpl_mokultur_white_images",
  single: "tmpl_mokultur_white_images",
};

export const MAX_OUTPUT_REQUESTS = OUTPUT_FORMATS.length;

/** Template choices for one format; `inactiveIds` hides templates an admin switched off. */
export function templatesForFormat(format: OutputFormat, inactiveIds?: Iterable<string> | null): Array<{ id: string; name: string }> {
  const all = format === "video"
    ? [...VIDEO_OUTPUT_TEMPLATES]
    : IMAGE_DESIGNS.filter((template) => template.allowedModes.includes(format)).map(({ id, name }) => ({ id, name }));
  const inactive = new Set(inactiveIds || []);
  const available = all.filter((template) => !inactive.has(template.id));
  return available.length ? available : all;
}

export function isTemplateForFormat(format: OutputFormat, templateId: string): boolean {
  return templatesForFormat(format).some((template) => template.id === templateId);
}

/**
 * Validates the `outputs` field of a create request. Each format appears at
 * most once, carries a template that fits it, and at least one is requested.
 */
export function parseOutputRequests(input: unknown): { requests: OutputRequest[]; error?: undefined } | { requests?: undefined; error: string } {
  let value = input;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return { error: "Pilihan output tidak valid." }; }
  }
  if (!Array.isArray(value)) return { error: "Pilihan output tidak valid." };
  if (value.length === 0) return { error: "Pilih minimal satu output." };
  if (value.length > MAX_OUTPUT_REQUESTS) return { error: "Terlalu banyak output dalam satu permintaan." };
  const requests: OutputRequest[] = [];
  for (const item of value) {
    const format = (item as any)?.format;
    const templateId = (item as any)?.templateId;
    if (!OUTPUT_FORMATS.some((option) => option.id === format)) return { error: "Jenis output tidak dikenal." };
    if (requests.some((request) => request.format === format)) return { error: "Setiap jenis output hanya bisa dipilih sekali." };
    const resolvedTemplate = typeof templateId === "string" && templateId ? templateId : DEFAULT_OUTPUT_TEMPLATE[format as OutputFormat];
    if (!isTemplateForFormat(format, resolvedTemplate)) return { error: "Template tidak cocok dengan jenis output." };
    requests.push({ format, templateId: resolvedTemplate });
  }
  return { requests };
}

export function sameOutputRequests(a: OutputRequest[], b: OutputRequest[]): boolean {
  return a.length === b.length && a.every((request, index) => request.format === b[index].format && request.templateId === b[index].templateId);
}

/** Display order is fixed (video, carousel, single) so the first output is predictable. */
export function orderOutputRequests(requests: OutputRequest[]): OutputRequest[] {
  const order = OUTPUT_FORMATS.map((option) => option.id);
  return [...requests].sort((a, b) => order.indexOf(a.format) - order.indexOf(b.format));
}

/** What a source produces when nobody touches "Buat juga": the worker reel, the upload image draft, or nothing. */
export type OutputSourceKind = "video" | "image" | "none";
export function defaultOutputPlan(kind: OutputSourceKind, imageMode: "single" | "carousel" = "single", imageTemplateId = DEFAULT_OUTPUT_TEMPLATE.single): OutputRequest[] {
  if (kind === "video") return [{ format: "video", templateId: DEFAULT_OUTPUT_TEMPLATE.video }];
  if (kind === "image") return [{ format: imageMode, templateId: imageTemplateId }];
  return [];
}
