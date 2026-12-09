import { CLEAN_REELS_ID, HIGHLIGHT_ID, IMAGE_DESIGNS, MUSIC_LAYOUTS, REELS_CARD_ID, REELS_DESIGNS, isReelsCoverTemplate, upgradeTemplateKey } from "@ngomten/template-engine";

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
  { id: "tmpl_classic_white_reels", name: "Classic White" },
  { id: REELS_CARD_ID, name: "Reels Card" },
  { id: "tmpl_pop_culture_spotlight_reels", name: "Pop Culture Spotlight" },
  { id: "tmpl_culture_collage_reels", name: "Culture Collage" },
  { id: "tmpl_song_lyrics", name: "Music" },
  { id: HIGHLIGHT_ID, name: "Highlight" },
  ...MUSIC_LAYOUTS.map(({ id, name }) => ({ id, name })),
  ...REELS_DESIGNS.map(({ id, name }) => ({ id, name })),
  { id: CLEAN_REELS_ID, name: "Kutipan + Gambar" },
];

/** The templates the app already starts each format with (worker reel, upload image default). */
export const DEFAULT_OUTPUT_TEMPLATE: Record<OutputFormat, string> = {
  video: "tmpl_classic_white_reels",
  carousel: "tmpl_classic_white_images",
  single: "tmpl_classic_white_images",
};

export const MAX_OUTPUT_REQUESTS = OUTPUT_FORMATS.length;

/** A template builder design as an output choice: "layer:<id>" (renders through tmpl_layers). */
export const isLayerChoice = (id: unknown): id is string => typeof id === "string" && /^layer:[A-Za-z0-9_-]{1,120}$/.test(id);
export interface LayerTemplateChoice { id: string; name: string; pages: number; /** "9:16" designs can dress a reel. */ format?: string }

/** A template as a workspace offers it (listWorkspaceTemplates): usable when isActive, under its own name. */
export interface WorkspaceTemplateChoice { id: string; name?: string | null; isActive?: boolean | null }

/**
 * Template choices for one format. With the workspace's templates, only the ones it enabled (and
 * the bank has active), under the workspace's names, in its order; possibly none. Without, every
 * template that fits the format (validation).
 */
export function templatesForFormat(format: OutputFormat, workspaceTemplates?: WorkspaceTemplateChoice[] | null, layerTemplates: LayerTemplateChoice[] = []): Array<{ id: string; name: string }> {
  // The workspace's own designs first: any of them as a single image, multi-page ones as carousels.
  const own = layerTemplates.filter((template) => format === "video" ? template.format === "9:16" : format === "single" || template.pages > 1).map((template) => ({ id: `layer:${template.id}`, name: template.name }));
  return [...own, ...bankTemplatesForFormat(format, workspaceTemplates)];
}

function bankTemplatesForFormat(format: OutputFormat, workspaceTemplates?: WorkspaceTemplateChoice[] | null): Array<{ id: string; name: string }> {
  const all = format === "video"
    ? [...VIDEO_OUTPUT_TEMPLATES]
    : IMAGE_DESIGNS.filter((template) => template.allowedModes.includes(format) && !isReelsCoverTemplate(template.id)).map(({ id, name }) => ({ id, name }));
  if (!workspaceTemplates) return all;
  return workspaceTemplates
    .filter((template) => template.isActive)
    .map((template) => ({ template, fits: all.find((item) => item.id === template.id) }))
    .filter((entry): entry is { template: WorkspaceTemplateChoice; fits: { id: string; name: string } } => Boolean(entry.fits))
    .map(({ template, fits }) => ({ id: fits.id, name: template.name || fits.name }));
}

/** The format's default template when the workspace offers it, else its first one (undefined: none). */
export function defaultTemplateFor(format: OutputFormat, workspaceTemplates?: WorkspaceTemplateChoice[] | null): string | undefined {
  const choices = bankTemplatesForFormat(format, workspaceTemplates);
  return choices.find((template) => template.id === DEFAULT_OUTPUT_TEMPLATE[format])?.id ?? choices[0]?.id;
}

export function isTemplateForFormat(format: OutputFormat, templateId: string): boolean {
  return templatesForFormat(format).some((template) => template.id === templateId);
}

/**
 * Validates the `outputs` field of a create request. Each format appears at
 * most once, carries a template that fits it, and at least one is requested.
 */
export function parseOutputRequests(input: unknown, options: { allowLayers?: boolean } = {}): { requests: OutputRequest[]; error?: undefined } | { requests?: undefined; error: string } {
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
    // Template ids from before 9 Dec 2026 (legacy-template-keys.ts) still name their template.
    const templateId = upgradeTemplateKey((item as any)?.templateId);
    if (!OUTPUT_FORMATS.some((option) => option.id === format)) return { error: "Jenis output tidak dikenal." };
    if (requests.some((request) => request.format === format)) return { error: "Setiap jenis output hanya bisa dipilih sekali." };
    const resolvedTemplate = typeof templateId === "string" && templateId ? templateId : DEFAULT_OUTPUT_TEMPLATE[format as OutputFormat];
    // Builder designs ("layer:<id>") are image outputs; the caller checks the design exists.
    const layer = options.allowLayers && isLayerChoice(resolvedTemplate);
    if (!layer && !isTemplateForFormat(format, resolvedTemplate)) return { error: "Template tidak cocok dengan jenis output." };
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
/** "article": a web article link (Bedah), which starts as a carousel. */
export type OutputSourceKind = "video" | "image" | "article" | "none";
export function defaultOutputPlan(kind: OutputSourceKind, imageMode: "single" | "carousel" = "single", imageTemplateId = DEFAULT_OUTPUT_TEMPLATE.single, workspaceTemplates?: WorkspaceTemplateChoice[] | null): OutputRequest[] {
  if (!workspaceTemplates) {
    if (kind === "video") return [{ format: "video", templateId: DEFAULT_OUTPUT_TEMPLATE.video }];
    if (kind === "image") return [{ format: imageMode, templateId: imageTemplateId }];
    if (kind === "article") return [{ format: "carousel", templateId: DEFAULT_OUTPUT_TEMPLATE.carousel }];
    return [];
  }
  // Only templates the workspace enabled; a format it offers none for starts without an output.
  const pick = (format: OutputFormat, preferred?: string) => templatesForFormat(format, workspaceTemplates).some((template) => template.id === preferred) ? preferred : defaultTemplateFor(format, workspaceTemplates);
  if (kind === "article") { const carousel = pick("carousel", DEFAULT_OUTPUT_TEMPLATE.carousel); return carousel ? [{ format: "carousel", templateId: carousel }] : []; }
  const templateId = kind === "video" ? pick("video", DEFAULT_OUTPUT_TEMPLATE.video) : kind === "image" ? pick(imageMode, imageTemplateId) : undefined;
  return templateId ? [{ format: kind === "video" ? "video" : imageMode, templateId }] : [];
}
