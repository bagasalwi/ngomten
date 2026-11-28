/** Every ready design of the template builder: the Kaca (glass) set and the Kreatif set. */
import { GLASS_PRESETS, type GlassPreset } from "./glass-presets";
import { CREATIVE_PRESETS } from "./creative-presets";
import { applyTone, toneOf, toneSetFits, type DesignToneSet } from "./design-tones";
import type { LayerDoc } from "./layers";

export const DESIGN_PRESETS: GlassPreset[] = [...GLASS_PRESETS, ...CREATIVE_PRESETS];

/** The colour sets (Warna desain) a document can switch between: those of the ready design it is, else none. */
function toneSetFor(doc: LayerDoc): DesignToneSet | null {
  for (const preset of DESIGN_PRESETS) if (preset.tones && toneSetFits(preset.tones, doc)) return preset.tones;
  return null;
}
/** Warna desain for the editors: the choices, and which one the document is in now (null: none of them). */
export function designTones(doc: LayerDoc): { tones: Array<{ id: string; label: string }>; current: string | null } {
  const set = toneSetFor(doc);
  return set ? { tones: set.tones.map(({ id, label }) => ({ id, label })), current: toneOf(set, doc) } : { tones: [], current: null };
}
/** The document in another colour set of its design; unchanged when it has no such tone. */
export function applyDesignTone(doc: LayerDoc, toneId: string): LayerDoc {
  const tone = toneSetFor(doc)?.tones.find((item) => item.id === toneId);
  return tone ? applyTone(doc, tone) : doc;
}
