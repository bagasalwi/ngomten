import { LAYERS_REEL_TEMPLATE_ID, LAYERS_TEMPLATE_ID, isLayersReel, normalizeLayerDoc, type LayerDoc } from "@mokusocial/template-engine";

/** Where "Jadikan default template" saves a design. */
export type TemplateDefaultTarget =
  | { kind: "template"; id: string; config: Record<string, unknown> }
  | { kind: "layer"; id: string; name: string; doc: LayerDoc }
  | { kind: "error"; error: string };

/**
 * A design from the bank keeps its settings as the workspace's default for that template. A
 * builder design (Reels or post) has no settings of its own in the bank: its design is the
 * builder template it came from, so this content's own copy of the design is saved as that
 * template. Only the design goes there, never the content's texts or pictures.
 */
export function templateDefaultTarget(templateId: string, config: Record<string, any> | null | undefined, layerTemplates: Array<{ id: string; name: string }>): TemplateDefaultTarget {
  const value = config || {};
  if (templateId !== LAYERS_TEMPLATE_ID && templateId !== LAYERS_REEL_TEMPLATE_ID && !isLayersReel(value.layoutStyle)) return { kind: "template", id: templateId, config: value };
  const source = layerTemplates.find((item) => item.id === value.layerTemplateId);
  if (!source) return { kind: "error", error: "Template desain ini sudah dihapus, jadi tidak ada yang bisa dijadikan default." };
  const parsed = normalizeLayerDoc(value.layerDoc);
  if ("error" in parsed) return { kind: "error", error: parsed.error };
  return { kind: "layer", id: source.id, name: source.name, doc: parsed.doc };
}
