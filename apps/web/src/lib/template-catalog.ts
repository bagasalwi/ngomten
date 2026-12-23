import { getBuiltInTemplateDefaults, isReelsCoverTemplate } from "@ngomten/template-engine";

/** How the Template pages sort and describe the bank's designs. */
export type CatalogTemplate = { id: string; type: string; defaultConfig?: Record<string, any> | null };

export const TEMPLATE_FORMATS = [{ value: "all", label: "Semua" }, { value: "carousel", label: "Gambar & carousel" }, { value: "video", label: "Video & reels" }];

/** Reels covers are stored as image templates but belong with video (the Reels editor's Cover panel). */
export const templateFormat = (template: CatalogTemplate) => (isReelsCoverTemplate(template.id) ? "video" : template.type);
export const templateFormatLabel = (template: CatalogTemplate) => (isReelsCoverTemplate(template.id) ? "Cover Reels" : template.type === "carousel" ? "Gambar & carousel" : "Video & reels");
export function templateSize(template: CatalogTemplate): { w: number; h: number } {
  const config: Record<string, any> = { ...getBuiltInTemplateDefaults(template.id), ...template.defaultConfig };
  return { w: Number(config.width) || 1080, h: Number(config.height) || (template.type === "video" ? 1920 : 1350) };
}
