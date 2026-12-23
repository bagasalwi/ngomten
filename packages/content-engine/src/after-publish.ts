import { allWorkspacePrefs, db, schema } from "@ngomten/database";
import { JobType } from "@ngomten/shared";
import { readAfterPublish, tidyHold, tidyTriggers, TIDY_PLATFORMS, type TidyAction, type TidyPublication } from "@ngomten/shared/src/after-publish";
import { and, eq, gte, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { setContentsArchived } from "./content-archive";
import { purgeContentFiles, type PurgeResult } from "./media-purge";

const DAY = 86_400_000;
/** After a storage error, the content is left alone this long before the next try. */
const RETRY_MS = 60 * 60_000;
const retryAt = new Map<string, number>();
const jsonObject = (value: unknown): Record<string, any> => {
  if (typeof value === "string") { try { return jsonObject(JSON.parse(value)); } catch { return {}; } }
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, any>) : {};
};

export interface TidyDeps {
  now?: Date;
  /** Contents handled in one round; the rest follow in the next. */
  limit?: number;
  purge?: (contentId: string, workspaceId: string) => Promise<PurgeResult>;
}

/**
 * Setelah tayang, run by the worker every minute: contents whose Instagram or Facebook post is out
 * lose their rendered files and source videos, or move to Arsip, as their workspace asked. The
 * rules (what starts it, what holds it back) are in shared/after-publish.ts. Each post is marked
 * once handled (`settings.tidied`), so files brought back with Buat ulang, or a content taken out
 * of Arsip, stay that way.
 */
export async function tidyPublished({ now = new Date(), limit = 20, purge }: TidyDeps = {}): Promise<{ purged: string[]; archived: string[] }> {
  const done = { purged: [] as string[], archived: [] as string[] };
  const removeFiles = purge ?? (async (id: string, workspaceId: string) => (await purgeContentFiles([id], workspaceId, "system", { scope: "videos", auto: true }))[0]);
  for (const { workspaceId, prefs } of await allWorkspacePrefs()) {
    const setting = readAfterPublish(jsonObject(prefs).afterPublish);
    const actions = ([["files", setting.deleteFilesSince], ["archive", setting.archiveSince]] as Array<[TidyAction, string | null]>).filter((action): action is [TidyAction, string] => Boolean(action[1]));
    if (!actions.length) continue;
    const earliest = new Date(Math.min(...actions.map(([, since]) => Date.parse(since))));
    const candidates = await db.select({ contentId: schema.publications.contentId, settings: schema.publications.settings, publishedAt: schema.publications.publishedAt }).from(schema.publications)
      .innerJoin(schema.contents, eq(schema.contents.id, schema.publications.contentId))
      .where(and(eq(schema.publications.workspaceId, workspaceId), eq(schema.publications.status, "published"), inArray(schema.publications.platform, TIDY_PLATFORMS), isNotNull(schema.publications.contentId),
        gte(schema.publications.publishedAt, earliest), lte(schema.publications.publishedAt, new Date(now.getTime() - setting.delayDays * DAY)),
        eq(schema.contents.workspaceId, workspaceId), isNull(schema.contents.deletedAt)));
    const open = candidates.filter((row) => actions.some(([action]) => !jsonObject(jsonObject(row.settings).tidied)[action]));
    const ids = [...new Set(open.map((row) => row.contentId!))].filter((id) => (retryAt.get(id) ?? 0) <= now.getTime());
    if (!ids.length) continue;

    const [contents, publications, outputs, jobs] = await Promise.all([
      db.select({ id: schema.contents.id, mediaPurgedAt: schema.contents.mediaPurgedAt }).from(schema.contents).where(inArray(schema.contents.id, ids)),
      db.select().from(schema.publications).where(inArray(schema.publications.contentId, ids)),
      db.select({ id: schema.contentOutputs.id, contentId: schema.contentOutputs.contentId, status: schema.contentOutputs.status }).from(schema.contentOutputs).where(inArray(schema.contentOutputs.contentId, ids)),
      db.select({ payload: schema.jobs.payload }).from(schema.jobs).where(and(inArray(schema.jobs.status, ["pending", "locked", "running"]),
        inArray(schema.jobs.type, [JobType.PUBLICATION_INSTAGRAM, JobType.PUBLICATION_FACEBOOK, JobType.PUBLICATION_TIKTOK]))),
    ]);
    const outputIds = outputs.map((output) => output.id);
    const renders = outputIds.length ? await db.select({ outputId: schema.renders.outputId, completedAt: schema.renders.completedAt }).from(schema.renders)
      .where(and(inArray(schema.renders.outputId, outputIds), eq(schema.renders.status, "completed"))) : [];
    const running = new Set(jobs.map((job) => jsonObject(job.payload).publicationId).filter((id): id is string => typeof id === "string"));

    for (const content of contents) {
      if (done.purged.length + done.archived.length >= limit) return done;
      const rows = publications.filter((row) => row.contentId === content.id) as TidyPublication[];
      const own = outputs.filter((output) => output.contentId === content.id);
      const ownIds = new Set(own.map((output) => output.id));
      if (tidyHold({ publications: rows, outputs: own, renders: renders.filter((render) => ownIds.has(render.outputId!)), running, now, delayDays: setting.delayDays })) continue;
      for (const [action, since] of actions) {
        const triggers = tidyTriggers(rows, action, since);
        if (!triggers.length) continue;
        if (action === "files" && !content.mediaPurgedAt) {
          const result = await removeFiles(content.id, workspaceId);
          // Being rendered or processed: the next round looks again. A storage error waits longer.
          if (!result?.ok) { if (!/Sedang/.test(result?.error || "")) retryAt.set(content.id, now.getTime() + RETRY_MS); break; }
          retryAt.delete(content.id);
          done.purged.push(content.id);
        } else if (action === "archive") {
          done.archived.push(...await setContentsArchived([content.id], workspaceId, "system", true, { auto: true }, now));
        }
        for (const row of triggers) {
          const settings = jsonObject(row.settings);
          row.settings = { ...settings, tidied: { ...jsonObject(settings.tidied), [action]: now.toISOString() } };
          await db.update(schema.publications).set({ settings: row.settings as Record<string, any> }).where(eq(schema.publications.id, row.id));
        }
      }
    }
  }
  return done;
}
