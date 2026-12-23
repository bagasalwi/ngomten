import { addDays, wibDay } from "$lib/content-filters";
import { buildContentListQueries, parseListFilters } from "./content-list";

/**
 * Unfinished contents for the dashboard's "Perlu dikerjakan". What is recent is work; what has been
 * lying there longer is named once, in one quiet line, so an old backlog never hides today's few.
 */
export const RECENT_DAYS = 14;

export type OpenWork = { count: number; older: number; href: string; olderHref: string };

/**
 * "Siap render": it can be rendered now (its files are here) and nobody used it yet: not
 * downloaded, not posted, not waiting to be posted. "Perlu dilengkapi" is the list's own filter.
 */
const KINDS = {
  render: { params: { stage: "generated", files: "kept", downloaded: "false", posted: "no" }, stage: "generated" },
  incomplete: { params: { kind: "incomplete" }, stage: null },
} as const;

/** The two halves of each kind: the page each opens, and the query that counts it (one and the same filter). */
export function openWorkQueries(workspaceId: string, now = new Date()) {
  const first = addDays(wibDay(now), -(RECENT_DAYS - 1));
  const half = (kind: keyof typeof KINDS, days: { from: string } | { to: string }) => {
    const params = new URLSearchParams({ ...KINDS[kind].params, ...days });
    return { href: `/content?${params}`, stage: KINDS[kind].stage, counts: buildContentListQueries(parseListFilters(params, workspaceId, now).query).counts };
  };
  const both = (kind: keyof typeof KINDS) => ({ recent: half(kind, { from: first }), older: half(kind, { to: addDays(first, -1) }) });
  return { render: both("render"), incomplete: both("incomplete") };
}

/** The list counts per stage; a kind that is one stage reads only that one. */
export const countOf = (rows: Array<{ stage: string; total: number }>, stage: string | null) => rows.reduce((sum, row) => sum + (!stage || row.stage === stage ? Number(row.total || 0) : 0), 0);

export async function openWork(workspaceId: string, now = new Date()): Promise<{ render: OpenWork; incomplete: OpenWork }> {
  const queries = openWorkQueries(workspaceId, now);
  const load = async ({ recent, older }: (typeof queries)["render"]): Promise<OpenWork> => {
    const [recentRows, olderRows] = await Promise.all([recent.counts, older.counts]);
    return { count: countOf(recentRows, recent.stage), older: countOf(olderRows, older.stage), href: recent.href, olderHref: older.href };
  };
  const [render, incomplete] = await Promise.all([load(queries.render), load(queries.incomplete)]);
  return { render, incomplete };
}
