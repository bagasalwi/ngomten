import { db, schema } from "@ngomten/database";
import { and, desc, eq, gt, inArray, isNull, type SQL } from "drizzle-orm";
import { actorDetails, type Actor } from "./actor";
import { downloadFreshness, type DownloadChannel, type DownloadEntry, type DownloadKind, type OutputRenderLike } from "../downloads";
import { contentDownloads } from "./render-downloads";

/**
 * Download (0044): every time a render leaves Ngomten — the editor's Download / Download cover, the
 * Konten list's Download and bulk ZIP, Simpan / Bagikan, or an agent's POST — one row with the
 * render it was. The same person taking the same file again within two minutes (a double click,
 * a retried download) stays one row.
 */
const SAME_DOWNLOAD_MS = 2 * 60_000;
const NOTE_MAX = 1000;

export interface RecordDownloadInput {
  workspaceId: string;
  contentId: string;
  outputId: string | null;
  renderId: string | null;
  kind: DownloadKind;
  channel: DownloadChannel;
  actor: Actor;
  note?: string | null;
  now?: Date;
}

export const cleanNote = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim().slice(0, NOTE_MAX) : null);

export async function recordDownload(input: RecordDownloadInput): Promise<{ id: string; created: boolean }> {
  const now = input.now ?? new Date();
  const note = cleanNote(input.note);
  const same: SQL[] = [
    eq(schema.contentDownloads.contentId, input.contentId),
    input.outputId ? eq(schema.contentDownloads.outputId, input.outputId) : isNull(schema.contentDownloads.outputId),
    input.renderId ? eq(schema.contentDownloads.renderId, input.renderId) : isNull(schema.contentDownloads.renderId),
    eq(schema.contentDownloads.userId, input.actor.userId),
    eq(schema.contentDownloads.channel, input.channel),
    eq(schema.contentDownloads.kind, input.kind),
    gt(schema.contentDownloads.downloadedAt, new Date(now.getTime() - SAME_DOWNLOAD_MS)),
  ];
  const [recent] = await db.select({ id: schema.contentDownloads.id }).from(schema.contentDownloads).where(and(...same)).limit(1);
  if (recent) {
    if (note) await db.update(schema.contentDownloads).set({ note }).where(eq(schema.contentDownloads.id, recent.id));
    return { id: recent.id, created: false };
  }
  const id = `dl_${now.getTime()}_${Math.random().toString(36).slice(2, 8)}`;
  await db.insert(schema.contentDownloads).values({
    id, workspaceId: input.workspaceId, contentId: input.contentId, outputId: input.outputId, renderId: input.renderId,
    userId: input.actor.userId, tokenId: input.actor.tokenId, channel: input.channel, kind: input.kind, note, downloadedAt: now,
  });
  await db.insert(schema.auditLogs).values({
    id: `aud_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
    eventType: "content.downloaded", entityType: "content", entityId: input.contentId, actorId: input.actor.userId,
    details: { downloadId: id, outputId: input.outputId, renderId: input.renderId, channel: input.channel, kind: input.kind, ...(note ? { note } : {}), ...actorDetails(input.actor) },
    createdAt: now,
  });
  return { id, created: true };
}

type DownloadRow = {
  id: string; contentId: string; outputId: string | null; renderId: string | null; userId: string | null; tokenId: string | null;
  channel: string; kind: string; note: string | null; downloadedAt: Date; userName: string | null; username: string | null;
};

const downloadColumns = {
  id: schema.contentDownloads.id, contentId: schema.contentDownloads.contentId, outputId: schema.contentDownloads.outputId,
  renderId: schema.contentDownloads.renderId, userId: schema.contentDownloads.userId, tokenId: schema.contentDownloads.tokenId,
  channel: schema.contentDownloads.channel, kind: schema.contentDownloads.kind, note: schema.contentDownloads.note,
  downloadedAt: schema.contentDownloads.downloadedAt, userName: schema.users.name, username: schema.users.username,
};

function toEntry(row: DownloadRow, outputs: OutputRenderLike[], tokenNames: Map<string, string>): DownloadEntry {
  return {
    id: row.id, contentId: row.contentId, outputId: row.outputId, renderId: row.renderId, userId: row.userId,
    by: { name: row.userName || "", username: row.username || null, token: row.tokenId ? tokenNames.get(row.tokenId) ?? "API" : null },
    channel: row.channel as DownloadEntry["channel"], kind: row.kind as DownloadEntry["kind"], note: row.note,
    downloadedAt: row.downloadedAt, freshness: downloadFreshness(row, outputs),
  };
}

/** Names of the API tokens these rows were made with (0046; empty before that table exists). */
async function tokenNamesFor(rows: DownloadRow[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.map((row) => row.tokenId).filter((id): id is string => Boolean(id)))];
  const names = new Map<string, string>();
  if (!ids.length || !(schema as any).apiTokens) return names;
  const tokens = (schema as any).apiTokens;
  const found = await db.select({ id: tokens.id, name: tokens.name }).from(tokens).where(inArray(tokens.id, ids)).catch(() => [] as Array<{ id: string; name: string }>);
  for (const token of found as Array<{ id: string; name: string }>) names.set(token.id, token.name);
  return names;
}

/** A content's downloads, newest first, each with whether the file is still the current render. */
export async function listDownloads(contentId: string, outputs: OutputRenderLike[]): Promise<DownloadEntry[]> {
  const rows = await db.select(downloadColumns).from(schema.contentDownloads)
    .leftJoin(schema.users, eq(schema.users.id, schema.contentDownloads.userId))
    .where(eq(schema.contentDownloads.contentId, contentId))
    .orderBy(desc(schema.contentDownloads.downloadedAt)) as DownloadRow[];
  const tokenNames = await tokenNamesFor(rows);
  return rows.map((row) => toEntry(row, outputs, tokenNames));
}

/** For Konten's rows: the newest download per content, how many there were, and its freshness. */
export interface ContentDownloadSummary {
  count: number;
  last: DownloadEntry;
}

export async function downloadSummaries(contentIds: string[]): Promise<Map<string, ContentDownloadSummary>> {
  const result = new Map<string, ContentDownloadSummary>();
  if (!contentIds.length) return result;
  const rows = await db.select(downloadColumns).from(schema.contentDownloads)
    .leftJoin(schema.users, eq(schema.users.id, schema.contentDownloads.userId))
    .where(inArray(schema.contentDownloads.contentId, contentIds))
    .orderBy(desc(schema.contentDownloads.downloadedAt)) as DownloadRow[];
  if (!rows.length) return result;
  const outputIds = [...new Set(rows.map((row) => row.outputId).filter((id): id is string => Boolean(id)))];
  const outputs = outputIds.length
    ? await db.select({ id: schema.contentOutputs.id, status: schema.contentOutputs.status, activeRenderId: schema.contentOutputs.activeRenderId })
      .from(schema.contentOutputs).where(inArray(schema.contentOutputs.id, outputIds))
    : [];
  const tokenNames = await tokenNamesFor(rows);
  for (const row of rows) {
    const current = result.get(row.contentId);
    if (current) current.count++;
    else result.set(row.contentId, { count: 1, last: toEntry(row, outputs, tokenNames) });
  }
  return result;
}

/** Changes a download's note (null clears it); false when the download is not this content's. */
export async function setDownloadNote(contentId: string, downloadId: string, note: unknown): Promise<boolean> {
  const [row] = await db.select({ id: schema.contentDownloads.id }).from(schema.contentDownloads)
    .where(and(eq(schema.contentDownloads.id, downloadId), eq(schema.contentDownloads.contentId, contentId))).limit(1);
  if (!row) return false;
  await db.update(schema.contentDownloads).set({ note: cleanNote(note) }).where(eq(schema.contentDownloads.id, downloadId));
  return true;
}

const newId = (prefix: string, now: Date, index: number) => `${prefix}_${now.getTime()}_${index.toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/**
 * Tandai sudah di-download: a "manual" download for each rendered output of these contents — files
 * taken before Ngomten recorded downloads (7 Nov 2026) or outside it — with the render they
 * were, so "versi lama" still works. Contents already downloaded, not in this workspace, in
 * Tempat sampah, or with nothing rendered are skipped and say why.
 */
export async function markDownloaded(input: { workspaceId: string; contentIds: string[]; actor: Actor; note?: unknown; now?: Date }) {
  const now = input.now ?? new Date();
  const note = cleanNote(input.note);
  const ids = [...new Set(input.contentIds.filter((id) => typeof id === "string" && id))];
  const marked: Array<{ contentId: string; downloadIds: string[] }> = [];
  const skipped: Array<{ contentId: string; reason: string }> = [];
  if (!ids.length) return { marked, skipped };
  const live = new Set((await db.select({ id: schema.contents.id }).from(schema.contents)
    .where(and(inArray(schema.contents.id, ids), eq(schema.contents.workspaceId, input.workspaceId), isNull(schema.contents.deletedAt)))).map((row) => row.id));
  const taken = live.size
    ? new Set((await db.selectDistinct({ contentId: schema.contentDownloads.contentId }).from(schema.contentDownloads).where(inArray(schema.contentDownloads.contentId, [...live]))).map((row) => row.contentId))
    : new Set<string>();
  const files = await contentDownloads([...live].filter((id) => !taken.has(id)));
  const rows: Array<typeof schema.contentDownloads.$inferInsert> = [];
  const audits: Array<typeof schema.auditLogs.$inferInsert> = [];
  for (const contentId of ids) {
    if (!live.has(contentId)) { skipped.push({ contentId, reason: "Konten tidak ditemukan." }); continue; }
    if (taken.has(contentId)) { skipped.push({ contentId, reason: "Sudah di-download." }); continue; }
    const outputs = files.get(contentId) || [];
    if (!outputs.length) { skipped.push({ contentId, reason: "Belum ada hasil render." }); continue; }
    const downloadIds: string[] = [];
    for (const output of outputs) {
      const id = newId("dl", now, rows.length);
      downloadIds.push(id);
      rows.push({
        id, workspaceId: input.workspaceId, contentId, outputId: output.outputId, renderId: output.renderId,
        userId: input.actor.userId, tokenId: input.actor.tokenId, channel: "manual", kind: output.kind, note, downloadedAt: now,
      });
    }
    audits.push({
      id: newId("aud", now, audits.length), eventType: "content.marked_downloaded", entityType: "content", entityId: contentId, actorId: input.actor.userId,
      details: { downloadIds, channel: "manual", outputIds: outputs.map((output) => output.outputId), ...(note ? { note } : {}), ...actorDetails(input.actor) }, createdAt: now,
    });
    marked.push({ contentId, downloadIds });
  }
  for (let index = 0; index < rows.length; index += 200) await db.insert(schema.contentDownloads).values(rows.slice(index, index + 200));
  for (let index = 0; index < audits.length; index += 200) await db.insert(schema.auditLogs).values(audits.slice(index, index + 200));
  return { marked, skipped };
}

/**
 * Hapus tanda di-download (and Urungkan after Tandai): removes "manual" downloads only — these ids, or
 * every manual mark of these contents. Real downloads stay: they are facts.
 */
export async function unmarkDownloaded(input: { workspaceId: string; actor: Actor; downloadIds?: string[]; contentIds?: string[]; now?: Date }) {
  const now = input.now ?? new Date();
  const downloadIds = [...new Set((input.downloadIds || []).filter((id) => typeof id === "string" && id))];
  const contentIds = [...new Set((input.contentIds || []).filter((id) => typeof id === "string" && id))];
  if (!downloadIds.length && !contentIds.length) return { removed: 0, contentIds: [] as string[] };
  const which = downloadIds.length ? inArray(schema.contentDownloads.id, downloadIds) : inArray(schema.contentDownloads.contentId, contentIds);
  const rows = await db.select({ id: schema.contentDownloads.id, contentId: schema.contentDownloads.contentId }).from(schema.contentDownloads)
    .where(and(which, eq(schema.contentDownloads.workspaceId, input.workspaceId), eq(schema.contentDownloads.channel, "manual")));
  if (!rows.length) return { removed: 0, contentIds: [] as string[] };
  for (let index = 0; index < rows.length; index += 500) await db.delete(schema.contentDownloads).where(inArray(schema.contentDownloads.id, rows.slice(index, index + 500).map((row) => row.id)));
  const byContent = new Map<string, string[]>();
  for (const row of rows) byContent.set(row.contentId, [...(byContent.get(row.contentId) || []), row.id]);
  const audits = [...byContent].map(([contentId, ids], index) => ({
    id: newId("aud", now, index), eventType: "content.download_unmarked", entityType: "content", entityId: contentId, actorId: input.actor.userId,
    details: { downloadIds: ids, ...actorDetails(input.actor) }, createdAt: now,
  }));
  for (let index = 0; index < audits.length; index += 200) await db.insert(schema.auditLogs).values(audits.slice(index, index + 200));
  return { removed: rows.length, contentIds: [...byContent.keys()] };
}
