/** App Admin operations on workspaces and memberships (routes under /api/workspaces). */
import { db, schema, isWorkspaceRole, type WorkspaceRole } from "@mokusocial/database";
import { and, asc, eq, inArray } from "drizzle-orm";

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
  return workspaces.map((workspace) => ({
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    createdAt: workspace.createdAt,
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

/** A new workspace: every catalogue template enabled, with empty defaults (code defaults apply). */
export async function createWorkspace(input: { name: string; slug: string }) {
  const now = new Date();
  const id = `ws_${input.slug.replace(/-/g, "_").slice(0, 40)}_${Math.random().toString(36).slice(2, 6)}`;
  const templates = await db.select({ id: schema.templates.id }).from(schema.templates);
  await db.transaction(async (tx) => {
    // created_at from the database clock, like the Mokultur row from 0016: workspaces are ordered by
    // it ("first workspace"), and drizzle writes Date values as UTC while current_timestamp() is local.
    await tx.insert(schema.workspaces).values({ id, name: input.name, slug: input.slug });
    if (templates.length) {
      await tx.insert(schema.workspaceTemplates).values(templates.map((template, index) => ({
        workspaceId: id, templateId: template.id, defaultConfig: {}, isEnabled: true, sort: index, createdAt: now, updatedAt: now,
      })));
    }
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
