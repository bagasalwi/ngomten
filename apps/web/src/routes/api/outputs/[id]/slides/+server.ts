import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { contentEngine } from "@ngomten/content-engine";
import { db, schema } from "@ngomten/database";
import { LAYERS_TEMPLATE_ID, RANKING_LIST_ID, validateEditorialStyleOverrides, validateSlideImageReferences } from "@ngomten/template-engine";
import { eq } from "drizzle-orm";

/**
 * A page more. `insertAfterSlideId` names the page before it (else it is the last), `styleOverrides`
 * is its own look. `restore: true` puts a removed page back (Ctrl+Z): exactly its content, and first
 * when no page is named. One request, so a page never comes back without its look or in another place.
 */
export const POST: RequestHandler = async ({ params, request, locals }) => {
  await outputInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const [output] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, params.id)).limit(1);
  if (output?.templateId === "tmpl_news_new_images") {
    throw error(400, "Template News New memakai satu komposisi gambar dan tidak mendukung halaman tambahan.");
  }
  if (output?.templateId === RANKING_LIST_ID) {
    throw error(400, "Ranking List memakai satu gambar; tambahkan baris di daftar, bukan halaman.");
  }
  if (output?.templateId === LAYERS_TEMPLATE_ID && (output.config as Record<string, any>)?.imageMode !== "carousel") {
    throw error(400, "Gambar tunggal berisi satu halaman.");
  }
  const body = await request.json();
  const slideType = body.templateSlideType || "textImage";
  // Which of these a template offers is checked by contentEngine.addSlide (its slideTypes).
  const allowedTypes = ["cover", "textImage", "fullImage", "quote", "closing", "twoImage", "grid4", "imageCaption", "textOnly", "photos", "textPhotos", "product", "eventCover", "eventMoment", "eventStats", "eventSpotlight", "eventRundown", "eventRecap"];
  if (!allowedTypes.includes(slideType)) throw error(400, "Jenis halaman tidak valid.");
  const imageError = validateSlideImageReferences(body.content);
  if (imageError) throw error(400, imageError);
  const styleError = validateEditorialStyleOverrides(body.styleOverrides);
  if (styleError) throw error(400, styleError);

  const slide = await contentEngine.addSlide(
    params.id,
    slideType,
    body.content || {},
    typeof body.insertAfterSlideId === "string" ? body.insertAfterSlideId : undefined,
    { styleOverrides: body.styleOverrides ?? {}, restore: body.restore === true }
  );

  await db.update(schema.contentOutputs).set({ status: "ready", updatedAt: new Date() }).where(eq(schema.contentOutputs.id, params.id));

  return json({ slide }, { status: 201 });
};
