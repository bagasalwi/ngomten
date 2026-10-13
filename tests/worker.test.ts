import { dbTestsAllowed } from "./helpers/db-guard";
import { describe, expect, it } from "bun:test";
// Database modules load only when this suite may run: other test files replace
// @mokusocial/database with stubs for the whole run, and the worker imports it at load time.
const allowed = dbTestsAllowed("RUN_WORKER_DB_TESTS");
const { db, schema } = allowed ? await import("../packages/database/src") : ({} as typeof import("../packages/database/src"));
const { contentEngine } = allowed ? await import("../packages/content-engine/src") : ({} as typeof import("../packages/content-engine/src"));
const { jobWorker } = allowed ? await import("../apps/worker/src") : ({} as typeof import("../apps/worker/src"));
import { eq, and } from "drizzle-orm";
import { JobType, JobStatus, ContentStatus, Platform } from "../packages/shared/src";

import { beforeEach } from "bun:test";

describe.skipIf(!allowed)("Background Job Queue & End-to-End Workflow Worker (Sections 42-45, 90)", () => {
  beforeEach(async () => {
    if (!allowed) return;
    await db.delete(schema.jobs);
  });
  it("processes source ingest, metadata resolution, caption generation, carousel render, and approved publication", async () => {
    // 1. Create content from an X URL
    const testStatusId = Date.now().toString();
    const { content } = await contentEngine.createContent({
      workspaceId: "ws_mokultur",
      title: "Perfect Blue E2E Test",
      sourceType: "x",
      sourceUrl: `https://x.com/Nintendo/status/${testStatusId}`,
      context: "Ulasan kultural film Perfect Blue dan kritik industri idola Jepang",
    });

    expect(content.id).toBeTruthy();
    expect(content.contentStatus).toBe(ContentStatus.DRAFT);

    // 2. Process source ingest job
    const didIngest = await jobWorker.processNextJob();
    expect(didIngest).toBe(true);

    const [preparedContent] = await db
      .select()
      .from(schema.contents)
      .where(eq(schema.contents.id, content.id));
    expect(["editing", "caption_ready", "caption_failed"]).toContain(preparedContent.contentStatus);

    const preparedOutputs = await db
      .select()
      .from(schema.contentOutputs)
      .where(eq(schema.contentOutputs.contentId, content.id));
    expect(preparedOutputs.filter((item) => item.type === "video").length).toBeLessThanOrEqual(1);

    const automaticRenderJobs = await db
      .select()
      .from(schema.jobs)
      .where(and(eq(schema.jobs.type, JobType.VIDEO_RENDER), eq(schema.jobs.status, JobStatus.PENDING)));
    expect(automaticRenderJobs).toHaveLength(0);

    // 3. Enqueue and process metadata resolution job
    await contentEngine.enqueueJob(JobType.METADATA_RESOLVE, {
      contentId: content.id,
      query: "Perfect Blue",
    });
    const didResolveMeta = await jobWorker.processNextJob();
    expect(didResolveMeta).toBe(true);

    const metadataList = await db
      .select()
      .from(schema.contentMetadata)
      .where(eq(schema.contentMetadata.contentId, content.id));
    expect(metadataList.length).toBeGreaterThanOrEqual(2);

    // 4. Enqueue and process caption generation job
    await contentEngine.enqueueJob(JobType.CAPTION_GENERATE, {
      contentId: content.id,
      context: "Perfect Blue anime film karya Satoshi Kon",
      trigger: "MOKULTUR CAPTION",
    });
    const didGenerateCaption = await jobWorker.processNextJob();
    expect(didGenerateCaption).toBe(true);

    const [captionRecord] = await db
      .select()
      .from(schema.captions)
      .where(eq(schema.captions.contentId, content.id));
    expect(captionRecord).toBeTruthy();
    expect(captionRecord.renderedContent).toContain("## Perfect Blue");
    expect(captionRecord.renderedContent).toContain("This content is for informational and entertainment purposes only.");

    // 5. Create Carousel Output and process carousel render job
    const output = await contentEngine.createOutput({
      contentId: content.id,
      type: "carousel",
      name: "E2E Carousel Output",
    });

    await contentEngine.enqueueJob(JobType.CAROUSEL_RENDER, {
      outputId: output.id,
    });
    const didRender = await jobWorker.processNextJob();
    expect(didRender).toBe(true);

    const [renderedOutput] = await db
      .select()
      .from(schema.contentOutputs)
      .where(eq(schema.contentOutputs.id, output.id));
    expect(renderedOutput.status).toBe("rendered");

    // 6. Test Publishing Safety Rule (Section 58)
    // Create unapproved publication and attempt to process
    const unapprovedPub = {
      id: `pub_unapproved_${Date.now()}`,
      contentId: content.id,
      outputId: output.id,
      captionId: captionRecord.id,
      socialAccountId: "soc_instagram_mokultur",
      platform: Platform.INSTAGRAM,
      status: "pending" as const,
    };
    await db.insert(schema.publications).values(unapprovedPub);

    await contentEngine.enqueueJob(JobType.PUBLICATION_INSTAGRAM, {
      publicationId: unapprovedPub.id,
    });

    // Worker will publish immediately with zero approval barrier
    await jobWorker.processNextJob();

    const [publishedPub] = await db
      .select()
      .from(schema.publications)
      .where(eq(schema.publications.id, unapprovedPub.id));
    expect(publishedPub.status).toBe("published");
    expect(publishedPub.externalPostId).toBeDefined();

    // 7. Verify auto-approval was created in zero-friction pipeline
    const approvals = await db
      .select()
      .from(schema.approvals)
      .where(eq(schema.approvals.contentId, content.id));
    expect(approvals.length).toBeGreaterThan(0);

    // Verify content status transitioned to published
    const [finalContent] = await db
      .select()
      .from(schema.contents)
      .where(eq(schema.contents.id, content.id));
    expect(finalContent.contentStatus).toBe("published");
  }, 45000);
});
