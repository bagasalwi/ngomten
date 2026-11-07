import { db, schema } from "@mokusocial/database";
import { and, desc, eq, gt, inArray, isNull, type SQL } from "drizzle-orm";
import { actorDetails, type Actor } from "./actor";
import { downloadFreshness, type DownloadChannel, type DownloadEntry, type DownloadKind, type OutputRenderLike } from "../downloads";

/**
 * Unduhan (0044): every time a render leaves Mokusocial — the editor's Download / Unduh cover, the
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
