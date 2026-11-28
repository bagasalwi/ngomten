/**
 * Warna desain: one ready design in more than one colour set, e.g. Obrolan as a dark chat over the
 * blurred picture or as a white chat on a plain white page. A tone sets the page background and
 * colours of layers named in it (by layer name, which the presets keep fixed); positions and sizes
 * are left alone, so a content's own moved or resized copy keeps its layout when it switches.
 */
import type { Layer, LayerDoc } from "./layers";

export interface DesignTone {
  id: string;
  label: string;
  /** Every page's background. */
  background: string;
  /** Changes per layer name (colours, a layer shown or hidden). */
  layers: Record<string, Partial<Layer>>;
}
export interface DesignToneSet {
  /** Layer names a document must have to be this design (the tones apply to it). */
  match: string[];
  tones: DesignTone[];
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Whether a document is the design these tones belong to. */
export const toneSetFits = (set: DesignToneSet, doc: LayerDoc): boolean => set.match.every((name) => doc.layers.some((l) => l.name === name));

/** The tone a document is in now: the one whose background it has, else null. */
export const toneOf = (set: DesignToneSet, doc: LayerDoc): string | null => set.tones.find((tone) => same(tone.background, doc.background))?.id ?? null;

/** The document in `tone`: every page's background and the named layers' colours; the rest stays. */
export function applyTone(doc: LayerDoc, tone: DesignTone): LayerDoc {
  const recolour = (layers: Layer[]) => layers.map((l) => (tone.layers[l.name] ? { ...l, ...tone.layers[l.name] } : l));
  return {
    ...doc,
    background: tone.background,
    layers: recolour(doc.layers),
    ...(doc.pages ? { pages: doc.pages.map((page) => ({ ...page, background: tone.background, layers: recolour(page.layers) })) } : {}),
  };
}
