/** Every ready design of the template builder: the Kaca (glass) set and the Kreatif set. */
import { GLASS_PRESETS, type GlassPreset } from "./glass-presets";
import { CREATIVE_PRESETS } from "./creative-presets";

export const DESIGN_PRESETS: GlassPreset[] = [...GLASS_PRESETS, ...CREATIVE_PRESETS];
