/**
 * "Duplikat output": a second output of the same content with the same design, texts and pages,
 * to change without touching the first. Designs with two frames (Classic White and Kutipan +
 * Gambar as a Reel, Ranking List) can be copied straight into the other frame ("Duplikat sebagai 4:5").
 */
import { db, schema } from "@mokusocial/database";
import { asc, eq } from "drizzle-orm";
import { twoFrameDesign, type OutputRatio, type TwoFrameDesign } from "@mokusocial/template-engine";

type OutputLike = { type: string; templateId: string | null; config: Record<string, any> | null };
type SlideLike = { position: number; templateSlideType: string; content: Record<string, any>; styleOverrides: Record<string, any> | null };

const clone = <T,>(value: T): T => (value == null ? value : JSON.parse(JSON.stringify(value)));

/** "Nama (salinan)", numbered when that name is taken; "Nama 4:5" for a copy into another frame. */
function copyName(name: string, taken: string[], ratio?: OutputRatio): string {
  const base = ratio ? `${name.replace(/ (9:16|4:5)$/, "")} ${ratio}` : `${name} (salinan)`;
  if (!taken.includes(base)) return base;
  for (let n = 2; ; n++) {
    const next = ratio ? `${base} (${n})` : `${name} (salinan ${n})`;
    if (!taken.includes(next)) return next;
  }
}

export function planOutputCopy(
  source: OutputLike & { contentId: string; name: string; status: string; templateVersion: number | null },
  slides: SlideLike[],
  takenNames: string[],
  options: { ratio?: OutputRatio; design?: TwoFrameDesign } = {},
) {
  const design = options.design ?? twoFrameDesign(source);
  if (options.ratio && !design.cleanReel && !design.classicWhite && !design.ranking) throw new Error("Desain ini hanya punya satu ukuran.");
  const config = clone(source.config || {}) as Record<string, any>;
  const pages = [...slides].sort((a, b) => a.position - b.position).map((slide, index) => ({
    position: index + 1, templateSlideType: slide.templateSlideType, content: clone(slide.content), styleOverrides: clone(slide.styleOverrides),
  }));
  if (options.ratio && (design.cleanReel || design.classicWhite)) config.aspectRatio = options.ratio;
  // Ranking List: the first page's look decides the canvas (rankingCanvasSize).
  if (options.ratio && design.ranking && pages[0]) pages[0].styleOverrides = { ...(pages[0].styleOverrides || {}), rankingFormat: options.ratio };
  return {
    output: {
      contentId: source.contentId, type: source.type, name: copyName(source.name, takenNames, options.ratio),
      // Nothing is rendered for the copy yet: "ready" unless the original never left draft.
      status: source.status === "draft" ? "draft" : "ready",
      templateId: source.templateId, templateVersion: source.templateVersion, config, activeRenderId: null,
    },
    slides: pages,
  };
}

/** Copies an output (and its pages) inside its content; `ratio` copies it into the design's other frame. */
export async function duplicateOutput(outputId: string, options: { ratio?: OutputRatio } = {}) {
  const [source] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, outputId)).limit(1);
  if (!source) throw new Error(`Output ${outputId} not found`);
  const slides = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, outputId)).orderBy(asc(schema.carouselSlides.position));
  const siblings = await db.select({ name: schema.contentOutputs.name }).from(schema.contentOutputs).where(eq(schema.contentOutputs.contentId, source.contentId));
  const plan = planOutputCopy(source, slides, siblings.map((row) => row.name), options);
  const now = new Date();
  const id = `out_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  await db.insert(schema.contentOutputs).values({ id, ...plan.output, createdAt: now, updatedAt: now });
  if (plan.slides.length) {
    await db.insert(schema.carouselSlides).values(plan.slides.map((slide, index) => ({
      id: `sld_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`, outputId: id, ...slide, createdAt: now, updatedAt: now,
    })));
  }
  const [output] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, id)).limit(1);
  return output;
}
