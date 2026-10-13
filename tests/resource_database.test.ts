import { dbTestsAllowed } from "./helpers/db-guard";
import { workspaceLocals } from "./helpers/workspace-locals";
import { expect, test } from "bun:test";
import { db, schema } from "../packages/database/src";
import { eq, inArray } from "drizzle-orm";
import { listContents } from "../apps/web/src/lib/server/content-list";
import { load } from "../apps/web/src/routes/content/[id]/+page.server";

test.skipIf(!dbTestsAllowed("RUN_RESOURCE_DB_TESTS"))("MariaDB paginates workflow stages and scopes content slides", async () => {
  const token = `resource_${Date.now()}`;
  const ids = [`${token}_a`, `${token}_b`, `${token}_c`];
  const outputs = ids.map(id => `${id}_out`);
  try {
    await db.insert(schema.contents).values(ids.map((id, i) => ({
      id, workspaceId: "ws_mokultur", sourceKey: id, title: `${token} 100%_done!`, sourceType: "text", contentStatus: i === 0 ? "draft" : "caption_ready",
    })));
    await db.insert(schema.contentOutputs).values(outputs.map((id, i) => ({
      id, contentId: ids[i], type: "carousel", name: "Fixture", config: {}, status: i === 1 ? "rendered" : "ready",
    })));
    await db.insert(schema.carouselSlides).values(outputs.map((outputId, i) => ({
      id: `${token}_slide_${i}`, outputId, position: 1, templateSlideType: "cover", content: {},
    })));
    const result = await listContents({ workspaceId: "ws_mokultur", q: `${token} 100%_done!`, limit: 1, stage: "generated" });
    expect(result.contents.map(row => row.id)).toEqual([ids[2]]);
    expect(result.counts).toEqual({ all: 3, draft: 1, generated: 1, rendered: 1 });
    expect(result.hasMore).toBe(false);
    const page = await listContents({ workspaceId: "ws_mokultur", q: token, limit: 1 });
    expect(page.contents).toHaveLength(1);
    expect(page.hasMore).toBe(true);
    const detail = await load({ params: { id: ids[0] }, locals: workspaceLocals() } as any) as any;
    expect(detail.slides.map((row: any) => row.outputId)).toEqual([outputs[0]]);
  } finally {
    await db.delete(schema.carouselSlides).where(inArray(schema.carouselSlides.outputId, outputs));
    await db.delete(schema.contentOutputs).where(inArray(schema.contentOutputs.id, outputs));
    await db.delete(schema.contents).where(inArray(schema.contents.id, ids));
  }
});
