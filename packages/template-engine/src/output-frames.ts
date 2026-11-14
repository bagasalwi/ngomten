/**
 * The frames an output's design is rendered in. Most designs have one; three have a second one that
 * the renderer really draws: Classic White and Kutipan + Gambar as a Reel (9:16 or 4:5), and Ranking
 * List (4:5 or 9:16).
 */
import { isCleanReel } from "./clean-reels";
import { isClassicWhiteReels } from "./classic-white-reels";
import { imageDesignForTemplate } from "./editorial-designs";

export type OutputRatio = "9:16" | "4:5";
/** Which two-frame design an output uses (neither: one frame). */
export type TwoFrameDesign = { cleanReel?: boolean; classicWhite?: boolean; ranking?: boolean };
type OutputLike = { type: string; templateId?: string | null; config?: Record<string, any> | null };

export const twoFrameDesign = (output: OutputLike): TwoFrameDesign => ({
  cleanReel: output.type === "video" && (isCleanReel(output.templateId) || isCleanReel(output.config?.layoutStyle)),
  // The layout decides (an output keeps its first template id when its layout is switched in the editor).
  classicWhite: output.type === "video" && (output.config?.layoutStyle ? isClassicWhiteReels(output.config.layoutStyle) : isClassicWhiteReels(output.templateId)),
  ranking: output.type === "carousel" && imageDesignForTemplate(output.templateId || "") === "ranking-list",
});

/** The frame this output could be copied into, or null when its design has one frame. */
export function otherRatio(output: OutputLike, firstSlideStyle?: Record<string, any> | null, design: TwoFrameDesign = twoFrameDesign(output)): OutputRatio | null {
  if (design.cleanReel || design.classicWhite) return output.config?.aspectRatio === "4:5" ? "9:16" : "4:5";
  if (design.ranking) return (firstSlideStyle?.rankingFormat ?? output.config?.editorialStyle?.rankingFormat) === "9:16" ? "4:5" : "9:16";
  return null;
}
