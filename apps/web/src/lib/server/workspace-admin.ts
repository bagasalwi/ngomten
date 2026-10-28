/** App Admin operations on workspaces and memberships (routes under /api/workspaces). */
import { db, schema, isWorkspaceRole, type WorkspaceRole } from "@mokusocial/database";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { contentEngine } from "@mokusocial/content-engine";
import { starterCaptionProfileRow } from "./caption-profiles";

export interface WorkspaceMemberRow {
  userId: string;
  name: string;
  username: string | null;
  email: string;
  appRole: string;
  role: WorkspaceRole;
}

export interface WorkspaceWithMembers {
  id: string;
  name: string;
  slug: string;
  createdAt: Date;
  /** Number of contents, shown before deleting the workspace. */
  contentCount: number;
  members: WorkspaceMemberRow[];
}

export function slugify(value: string): string {
  return value.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
}

export function validateWorkspaceName(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return "Nama workspace wajib diisi.";
  if (value.trim().length > 100) return "Nama workspace maksimal 100 karakter.";
  return null;
}

export function validateWorkspaceSlug(value: unknown): string | null {
  if (typeof value !== "string" || !/^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(value)) {
    return "Slug hanya huruf kecil, angka dan tanda hubung (maks. 64).";
  }
  return null;
}

export async function listWorkspacesWithMembers(): Promise<WorkspaceWithMembers[]> {
  const workspaces = await db.select().from(schema.workspaces).orderBy(asc(schema.workspaces.createdAt), asc(schema.workspaces.name));
  if (!workspaces.length) return [];
  const members = await db.select({
    workspaceId: schema.workspaceMembers.workspaceId,
    userId: schema.users.id,
    name: schema.users.name,
    username: schema.users.username,
    email: schema.users.email,
    appRole: schema.users.role,
    role: schema.workspaceMembers.role,
  }).from(schema.workspaceMembers)
    .innerJoin(schema.users, eq(schema.users.id, schema.workspaceMembers.userId))
    .where(inArray(schema.workspaceMembers.workspaceId, workspaces.map((workspace) => workspace.id)))
    .orderBy(asc(schema.users.name));
  const counts = await db.select({ workspaceId: schema.contents.workspaceId, total: count() }).from(schema.contents)
    .where(inArray(schema.contents.workspaceId, workspaces.map((workspace) => workspace.id)))
    .groupBy(schema.contents.workspaceId);
  return workspaces.map((workspace) => ({
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    createdAt: workspace.createdAt,
    contentCount: Number(counts.find((row) => row.workspaceId === workspace.id)?.total ?? 0),
    members: members.filter((member) => member.workspaceId === workspace.id).map(({ workspaceId: _workspaceId, role, ...member }) => ({ ...member, role: isWorkspaceRole(role) ? role : "creator" })),
  }));
}

/** Each user's memberships, for the /users page. */
export async function membershipsByUser(userIds: string[]) {
  const result = new Map<string, Array<{ workspaceId: string; workspaceName: string; role: WorkspaceRole }>>();
  if (!userIds.length) return result;
  const rows = await db.select({
    userId: schema.workspaceMembers.userId,
    workspaceId: schema.workspaces.id,
    workspaceName: schema.workspaces.name,
    role: schema.workspaceMembers.role,
  }).from(schema.workspaceMembers)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.workspaceMembers.workspaceId))
    .where(inArray(schema.workspaceMembers.userId, userIds))
    .orderBy(asc(schema.workspaces.createdAt));
  for (const row of rows) {
    const list = result.get(row.userId) ?? [];
    list.push({ workspaceId: row.workspaceId, workspaceName: row.workspaceName, role: isWorkspaceRole(row.role) ? row.role : "creator" });
    result.set(row.userId, list);
  }
  return result;
}

/**
 * Templates a new workspace starts with (the rest stays one click away in "Tambah dari bank"):
 * the Classic White reel and the main image designs. They include every format's default
 * template (output-formats.ts DEFAULT_OUTPUT_TEMPLATE and the worker's automatic drafts), so
 * "Buat juga", uploads and monitors work from day one, and they need no setup beyond the brand.
 * Specialised layouts (Reels Card, Music, Highlight, the dark news reels, pop-culture reels,
 * Cinema/Notes/Spotlight and the first-generation templates) are added when a media wants them.
 */
export const DEFAULT_WORKSPACE_TEMPLATE_IDS = [
  "tmpl_mokultur_white_reels",
  "tmpl_mokultur_white_images",
  "tmpl_mokultur_single_image",
  "tmpl_mokultur_quote_card",
  "tmpl_mokultur_tweet_card",
  "tmpl_mokultur_news_poster_images",
  "tmpl_mokultur_news_new_images",
  "tmpl_mokultur_fact_card_images",
] as const;

/**
 * A new workspace: an empty brand (its admin fills it in on /brand), the neutral starter caption
 * profile, and the default template set (those active in the bank), with empty defaults.
 */
export async function createWorkspace(input: { name: string; slug: string }) {
  const now = new Date();
  const id = `ws_${input.slug.replace(/-/g, "_").slice(0, 40)}_${Math.random().toString(36).slice(2, 6)}`;
  const bank = await db.select({ id: schema.templates.id }).from(schema.templates)
    .where(and(inArray(schema.templates.id, [...DEFAULT_WORKSPACE_TEMPLATE_IDS]), eq(schema.templates.isActive, true)));
  const templateIds = DEFAULT_WORKSPACE_TEMPLATE_IDS.filter((templateId) => bank.some((row) => row.id === templateId));
  await db.transaction(async (tx) => {
    // created_at from the database clock, like the first workspace's row from 0016: workspaces are ordered by
    // it ("first workspace"), and drizzle writes Date values as UTC while current_timestamp() is local.
    await tx.insert(schema.workspaces).values({ id, name: input.name, slug: input.slug });
    if (templateIds.length) {
      await tx.insert(schema.workspaceTemplates).values(templateIds.map((templateId, index) => ({
        workspaceId: id, templateId, defaultConfig: {}, isEnabled: true, sort: index, createdAt: now, updatedAt: now,
      })));
    }
    await tx.insert(schema.captionProfiles).values(starterCaptionProfileRow(id, now));
  });
  return { id, name: input.name, slug: input.slug, createdAt: now };
}

export async function getWorkspace(id: string) {
  const [workspace] = await db.select().from(schema.workspaces).where(eq(schema.workspaces.id, id)).limit(1);
  return workspace ?? null;
}

export async function slugTaken(slug: string, exceptId?: string) {
  const [row] = await db.select({ id: schema.workspaces.id }).from(schema.workspaces).where(eq(schema.workspaces.slug, slug)).limit(1);
  return Boolean(row && row.id !== exceptId);
}

export async function setMember(workspaceId: string, userId: string, role: WorkspaceRole) {
  const now = new Date();
  await db.insert(schema.workspaceMembers).values({ workspaceId, userId, role, createdAt: now, updatedAt: now })
    .onDuplicateKeyUpdate({ set: { role, updatedAt: now } });
}

export async function getMember(workspaceId: string, userId: string) {
  const [row] = await db.select().from(schema.workspaceMembers)
    .where(and(eq(schema.workspaceMembers.workspaceId, workspaceId), eq(schema.workspaceMembers.userId, userId))).limit(1);
  return row ?? null;
}

export async function removeMember(workspaceId: string, userId: string) {
  await db.delete(schema.workspaceMembers)
    .where(and(eq(schema.workspaceMembers.workspaceId, workspaceId), eq(schema.workspaceMembers.userId, userId)));
}

/**
 * Delete a workspace and everything in it: contents (with outputs, assets, captions, slides,
 * publications and their files), jobs, brand kits, caption profiles, source monitors, social
 * accounts, template defaults and memberships. Accounts themselves stay. Cannot be undone.
 */
export async function deleteWorkspace(workspaceId: string, actorId: string): Promise<{ contents: number }> {
  const { count: contents } = await contentEngine.deleteAllContent(workspaceId, actorId);
  // Captions of other workspaces never point at this workspace's profiles, so they can go now.
  await db.delete(schema.captionProfiles).where(eq(schema.captionProfiles.workspaceId, workspaceId));
  await db.delete(schema.sourceMonitors).where(eq(schema.sourceMonitors.workspaceId, workspaceId));
  await db.delete(schema.socialAccounts).where(eq(schema.socialAccounts.workspaceId, workspaceId));
  await db.delete(schema.brandKits).where(eq(schema.brandKits.workspaceId, workspaceId));
  await db.delete(schema.workspaceTemplates).where(eq(schema.workspaceTemplates.workspaceId, workspaceId));
  await db.delete(schema.workspaceMembers).where(eq(schema.workspaceMembers.workspaceId, workspaceId));
  await db.delete(schema.workspaceInvites).where(eq(schema.workspaceInvites.workspaceId, workspaceId));
  await db.delete(schema.workspaces).where(eq(schema.workspaces.id, workspaceId));
  return { contents };
}

export async function workspaceCount(): Promise<number> {
  const [row] = await db.select({ total: count() }).from(schema.workspaces);
  return Number(row?.total ?? 0);
}
