import { dbTestsAllowed } from "./helpers/db-guard";
import { expect, test } from "bun:test";
import { MOKULTUR_WORKSPACE, workspaceLocals } from "./helpers/workspace-locals";
// These expectations are of the browser render path; the app may run images on the server (IMAGE_RENDER_EXECUTOR).
process.env.IMAGE_RENDER_EXECUTOR = "client";

test.skipIf(!dbTestsAllowed("RUN_CAROUSEL_DB_TESTS"))("one-slide carousel renders, can return to one slide, and cannot delete its last slide", async () => {
  const { db, schema } = await import("../packages/database/src");
  const { eq, inArray } = await import("drizzle-orm");
  const { contentEngine } = await import("../packages/content-engine/src");
  const { POST } = await import("../apps/web/src/routes/api/outputs/[id]/render/+server");
  const { DELETE } = await import("../apps/web/src/routes/api/slides/[id]/+server");
  const id = `single_slide_validation_${Date.now()}`;
  let outputId = "";
  const entities = [id];
  await db.insert(schema.contents).values({ id, workspaceId: MOKULTUR_WORKSPACE.id, sourceKey:id, title:"Single slide validation", sourceType:"text" });
  try {
    const output = await contentEngine.createOutput({ contentId:id, type:"carousel", name:"One slide fixture", templateId:"tmpl_mokultur_news_poster_images", config:{imageMode:"carousel"}, initialSlides:[{templateSlideType:"cover",content:{title:"One **slide**"},styleOverrides:{}}] });
    outputId=output.id;entities.push(outputId);
    const slides = await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId,outputId));
    expect(slides.length).toBe(1);entities.push(slides[0].id);
    const render = await POST({params:{id:outputId},locals:workspaceLocals(),request:new Request('http://localhost/render',{method:'POST'})} as any);
    expect(render.status).toBe(200);
    expect((await render.json()).manifest.slides.length).toBe(1);
    const extra = await contentEngine.addSlide(outputId,"textImage");entities.push(extra.id);
    expect((await DELETE({params:{id:extra.id},locals:workspaceLocals()} as any)).status).toBe(200);
    expect((await DELETE({params:{id:slides[0].id},locals:workspaceLocals()} as any)).status).toBe(400);
    expect((await db.select().from(schema.carouselSlides).where(eq(schema.carouselSlides.outputId,outputId))).length).toBe(1);
  } finally {
    if(outputId) {
      await db.delete(schema.renders).where(eq(schema.renders.outputId,outputId));
      await db.delete(schema.carouselSlides).where(eq(schema.carouselSlides.outputId,outputId));
      await db.delete(schema.contentOutputs).where(eq(schema.contentOutputs.id,outputId));
    }
    await db.delete(schema.auditLogs).where(inArray(schema.auditLogs.entityId,entities));
    await db.delete(schema.contents).where(eq(schema.contents.id,id));
  }
});
