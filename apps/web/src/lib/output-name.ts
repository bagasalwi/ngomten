/**
 * The name an output shows in the editor header and the output list.
 *
 * Automatic names follow the template the output uses now: an image output's "Gambar Tunggal: …" /
 * "Carousel: …", and the importer's "Classic White Reel" once the reel was moved to another
 * template (12 Nov 2026: a Reels Card stayed captioned "Classic White Reel"). A name a person or
 * another flow gave is kept.
 */
import { IMAGE_DESIGNS } from "@mokusocial/template-engine";

/** The name the importer gives every reel it makes (apps/worker). */
export const IMPORTED_REEL_NAME = "Classic White Reel";
const CLASSIC_WHITE_REELS_ID = "tmpl_mokultur_white_reels";

export function outputBaseName(
  output: { type?: string; name?: string | null; templateId?: string | null; config?: Record<string, any> | null } | null | undefined,
  templates: ReadonlyArray<{ id: string; name?: string | null }> = [],
): string {
  const name = output?.name || "";
  const imageTemplate = IMAGE_DESIGNS.find((definition) => definition.id === output?.templateId);
  if (imageTemplate && /^(Gambar Tunggal|Carousel): /.test(name)) {
    return `${output?.config?.imageMode === "single" ? "Gambar Tunggal" : "Carousel"}: ${imageTemplate.name}`;
  }
  if (output?.type === "video" && name === IMPORTED_REEL_NAME && output.templateId !== CLASSIC_WHITE_REELS_ID) {
    return templates.find((template) => template.id === output.templateId)?.name || name;
  }
  return name;
}
