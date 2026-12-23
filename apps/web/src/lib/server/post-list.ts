import { db, schema } from "@ngomten/database";
import { displayTitle } from "@ngomten/shared";
import { and, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { PostView } from "$lib/post-row";
import { thumbnailAssetIds } from "./content-thumbnails";
import { listPosts } from "./social-posts";

/** Publikasi's list: searched, filtered and counted by the server, so it stays right past the first page. */
export const POSTS_PER_PAGE = 30;
const MOST = 300;

const inStatus = (statuses: string[]) => sql`exists (select 1 from ${schema.publications} p where p.post_id = ${schema.socialPosts.id} and lower(p.status) in (${sql.join(statuses.map((status) => sql`${status}`), sql`, `)}))`;
const trouble = inStatus(["failed", "needs_action"]);
const waiting = inStatus(["queued", "processing", "pending", "scheduled", "publishing"]);
const live = inStatus(["published"]);
/** Each post is in one view: what asks for a look first, then what still waits, then what is out. */
const VIEW: Record<Exclude<PostView, "all">, SQL> = { trouble, scheduled: sql`(${waiting} and not ${trouble})`, live: sql`(${live} and not ${trouble} and not ${waiting})` };

export function buildPostListQueries({ workspaceId, view = "all", q = "", limit = POSTS_PER_PAGE }: { workspaceId: string; view?: PostView; q?: string; limit?: number }) {
  const term = q.trim().slice(0, 120), pattern = `%${term.replace(/[!%_]/g, (ch) => `!${ch}`)}%`;
  // The caption, or the title of the content it was made from.
  const search = term ? sql`(${schema.socialPosts.caption} like ${pattern} escape '!' or exists (select 1 from ${schema.publications} p inner join ${schema.contents} c on c.id = p.content_id
    where p.post_id = ${schema.socialPosts.id} and c.title like ${pattern} escape '!'))` : undefined;
  const mine = and(eq(schema.socialPosts.workspaceId, workspaceId), search);
  const count = (condition: SQL) => sql<number>`coalesce(sum(case when ${condition} then 1 else 0 end), 0)`.mapWith(Number);
  return {
    ids: db.select({ id: schema.socialPosts.id }).from(schema.socialPosts).where(view === "all" ? mine : and(mine, VIEW[view]))
      .orderBy(desc(schema.socialPosts.createdAt), desc(schema.socialPosts.id)).limit(limit + 1),
    counts: db.select({ all: sql<number>`count(*)`.mapWith(Number), scheduled: count(VIEW.scheduled), trouble: count(VIEW.trouble), live: count(VIEW.live) }).from(schema.socialPosts).where(mine),
  };
}

export async function postList(query: { workspaceId: string; view?: PostView; q?: string; limit?: number }) {
  const limit = Math.min(MOST, Math.max(1, Math.floor(query.limit || POSTS_PER_PAGE)));
  const queries = buildPostListQueries({ ...query, limit });
  const [rows, [counts]] = await Promise.all([queries.ids, queries.counts]);
  const ids = rows.slice(0, limit).map((row) => row.id);
  const posts = ids.length ? await listPosts(query.workspaceId, limit, ids) : [];
  const contentIds = [...new Set(posts.map((post) => post.contentId).filter((id): id is string => Boolean(id)))];
  const [contents, thumbs] = await Promise.all([
    contentIds.length ? db.select({ id: schema.contents.id, title: schema.contents.title, sourceType: schema.contents.sourceType, sourceUrl: schema.contents.sourceUrl, sourceExternalId: schema.contents.sourceExternalId, deletedAt: schema.contents.deletedAt })
      .from(schema.contents).where(inArray(schema.contents.id, contentIds)) : [],
    thumbnailAssetIds(contentIds),
  ]);
  const content = new Map(contents.map((row) => [row.id, row]));
  return {
    posts: posts.map((post) => {
      const from = post.contentId ? content.get(post.contentId) : undefined;
      // A content in Tempat sampah still names its post, but does not open.
      return { ...post, title: from ? displayTitle(from) : null, contentId: from && !from.deletedAt ? from.id : null, thumbAssetId: (post.contentId && thumbs.get(post.contentId)) || null };
    }),
    counts: counts ?? { all: 0, scheduled: 0, trouble: 0, live: 0 },
    /** More to show: the page asks for a longer list (?n=). */
    more: rows.length > limit ? Math.min(MOST, limit + POSTS_PER_PAGE) : null,
  };
}
