import { json, error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { outputInWorkspace, requireWorkspace } from "$lib/server/workspace";
import { contentEngine } from "@mokusocial/content-engine";
import { db, schema } from "@mokusocial/database";
import { LAYERS_TEMPLATE_ID, RANKING_LIST_ID, validateSlideImageReferences } from "@mokusocial/template-engine";
import { eq } from "drizzle-orm";

export const POST: RequestHandler = async ({ params, request, locals }) => {
  await outputInWorkspace(params.id, requireWorkspace(locals).workspace.id);
  const [output] = await db.select().from(schema.contentOutputs).where(eq(schema.contentOutputs.id, params.id)).limit(1);
  if (output?.templateId === "tmpl_mokultur_news_new_images") {
    throw error(400, "Template News New memakai satu komposisi gambar dan tidak mendukung slide tambahan.");
  }
  if (output?.templateId === RANKING_LIST_ID) {
    throw error(400, "Ranking List memakai satu gambar; tambahkan baris di daftar, bukan slide.");
  }
  if (output?.templateId === LAYERS_TEMPLATE_ID && (output.config as Record<string, any>)?.imageMode !== "carousel") {
    throw error(400, "Gambar tunggal berisi satu halaman.");
  }
  const body = await request.json();
  const slideType = body.templateSlideType || "textImage";
  // Which of these a template offers is checked by contentEngine.addSlide (its slideTypes).
  const allowedTypes = ["cover", "textImage", "fullImage", "quote", "closing", "twoImage", "grid4", "imageCaption", "textOnly", "photos", "textPhotos", "product", "eventCover", "eventMoment", "eventStats", "eventSpotlight", "eventRundown", "eventRecap"];
  if (!allowedTypes.includes(slideType)) throw error(400, "Tipe slide tidak valid.");
  const imageError = validateSlideImageReferences(body.content);
  if (imageError) throw error(400, imageError);

  const slide = await contentEngine.addSlide(
    params.id,
    slideType,
    body.content || {},
    typeof body.insertAfterSlideId === "string" ? body.insertAfterSlideId : undefined
  );

  await db.update(schema.contentOutputs).set({ status: "ready", updatedAt: new Date() }).where(eq(schema.contentOutputs.id, params.id));

  return json({ slide }, { status: 201 });
};
