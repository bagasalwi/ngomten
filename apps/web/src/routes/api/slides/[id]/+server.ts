import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { requireWorkspace, slideInWorkspace } from "$lib/server/workspace";
import { db, schema } from "@mokusocial/database";
import { contentEngine, syncContentTitle, syncImageCredit } from "@mokusocial/content-engine";
import { TRACKED_SLIDE_FIELDS, changedFields, recordChange } from "$lib/server/audit-trail";
import { actorOf } from "$lib/server/actor";
import { eq } from "drizzle-orm";
import { RANKING_LIST_ID, validateEditorialStyleOverrides, validateRankingContent, validateSlideImageReferences } from "@mokusocial/template-engine";

/** The images a page holds (asset ids in its slots), to tell when its pictures changed. */
const pageImages = (content: unknown) => (JSON.stringify(content ?? {}).match(/ast_[A-Za-z0-9_]+/g) ?? []).sort().join(" ");

/** The fields an editor may change; the slide's output and position are server-managed. */
const EDITABLE_SLIDE_FIELDS = ["content", "styleOverrides", "templateSlideType"] as const;

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
  await slideInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const raw = await request.json().catch(() => null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return json({ error: "Body harus berupa objek." }, { status: 400 });
  const body: Record<string, any> = {};
  for (const key of EDITABLE_SLIDE_FIELDS) if (raw[key] !== undefined) body[key] = raw[key];
  const styleError = validateEditorialStyleOverrides(body.styleOverrides);
  if (styleError) return json({ error: styleError }, { status: 400 });
  // Image slots hold a content image (asset id) or a Mokusocial file, never a URL from elsewhere.
  const imageError = validateSlideImageReferences(body.content);
  if (imageError) return json({ error: imageError }, { status: 400 });

  const [existing] = await db
    .select({ outputId: schema.carouselSlides.outputId, content: schema.carouselSlides.content })
    .from(schema.carouselSlides)
    .where(eq(schema.carouselSlides.id, params.id))
    .limit(1);
  if (!existing) return json({ error: "Slide not found" }, { status: 404 });
  // Ranking List rows: limits and image references (what blocks a render is checked at render time).
  if (body.content !== undefined) {
    const [output] = await db.select({ templateId: schema.contentOutputs.templateId }).from(schema.contentOutputs).where(eq(schema.contentOutputs.id, existing.outputId)).limit(1);
    const issue = output?.templateId === RANKING_LIST_ID ? validateRankingContent(body.content) : null;
    if (issue) return json({ error: issue }, { status: 400 });
  }

  await db
    .update(schema.carouselSlides)
    .set({
      ...body,
      updatedAt: new Date(),
    })
    .where(eq(schema.carouselSlides.id, params.id));

  await db
    .update(schema.contentOutputs)
    .set({ status: "ready", updatedAt: new Date() })
    .where(eq(schema.contentOutputs.id, existing.outputId));
  let creditedCaption: unknown = null;
  // A carousel's first page headline names the content (unless renamed, 0045), and its texts are
  // recorded with their values before and after (Riwayat aktivitas).
  if (body.content !== undefined) {
    const [owner] = await db.select({ contentId: schema.contentOutputs.contentId }).from(schema.contentOutputs).where(eq(schema.contentOutputs.id, existing.outputId)).limit(1);
    if (owner) {
      await syncContentTitle(owner.contentId).catch((cause) => console.warn("[slides] title not synced:", cause));
      const change = changedFields(existing.content, body.content, TRACKED_SLIDE_FIELDS);
      if (change) await recordChange({ contentId: owner.contentId, eventType: "slide.fields_changed", target: `slide:${params.id}`, actor: actorOf(locals), ...change, extra: { outputId: existing.outputId, slideId: params.id } })
        .catch((cause) => console.warn("[slides] change not recorded:", cause));
      // "Sumber gambar": when the page's pictures changed, the current caption credits the web
      // pictures the designs use now (Cari gambar; content-engine/image-credit.ts).
      if (pageImages(existing.content) !== pageImages(body.content)) {
        const credit = await syncImageCredit(owner.contentId).catch((cause) => { console.warn("[slides] image credit not synced:", cause); return null; });
        if (credit) {
          creditedCaption = credit.caption;
          await recordChange({
            contentId: owner.contentId, eventType: "caption.text_changed", target: `caption:${credit.caption.id}`, actor: actorOf(locals), extra: { captionId: credit.caption.id, reason: "image-credit" },
            before: { renderedContent: credit.before.renderedContent, structuredContent: credit.before.structuredContent },
            after: { renderedContent: credit.caption.renderedContent, structuredContent: credit.caption.structuredContent },
          }).catch((cause) => console.warn("[slides] caption change not recorded:", cause));
        }
      }
    }
  }

  const [updated] = await db
    .select()
    .from(schema.carouselSlides)
    .where(eq(schema.carouselSlides.id, params.id));

  // `caption`: the current caption, when this save changed its "Sumber gambar" line.
  return json({ slide: updated, ...(creditedCaption ? { caption: creditedCaption } : {}) });
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
  await slideInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const [slide] = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.id, params.id)).limit(1);
  if (slide) {
    const slides = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId, slide.outputId));
    const minimum = 1;
    if (slides.length <= minimum) return json({ success: false, error: `Output ini membutuhkan minimal ${minimum} slide.` }, { status: 400 });
  }
  await contentEngine.deleteSlide(params.id);
  return json({ success: true });
};
