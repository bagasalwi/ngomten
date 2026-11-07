/**
 * Workspaces and roles.
 *
 * - App Admin: users.role === "admin". Creates workspaces and users, owns AI/system settings and
 *   the template bank, may enter every workspace and acts as that workspace's admin there.
 * - Workspace admin: template defaults, brand kits, caption profiles, monitors, social accounts.
 * - Creator: creates, edits, renders and downloads content in the workspace.
 *
 * hooks.server.ts resolves the active workspace (cookie, else the first one the user may enter)
 * into locals.workspace / locals.membership. Routes use the require* helpers below, which throw
 * SvelteKit errors with a JSON body `{ error, message }` (status 401, 403 or 404).
 */
import { error, redirect } from "@sveltejs/kit";
import { db, schema, isWorkspaceRole, type WorkspaceRole } from "@mokusocial/database";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { AuthUser } from "./auth";

export const WORKSPACE_COOKIE = "mokusocial_workspace";
/** Friendly page for a signed-in user who belongs to no workspace yet. */
export const NO_WORKSPACE_PATH = "/tanpa-workspace";

export interface WorkspaceInfo {
  id: string;
  name: string;
  slug: string;
}

export interface Membership {
  workspaceId: string;
  /** Effective role here; the App Admin is always "admin". */
  role: WorkspaceRole;
  /** True when the role comes from being App Admin rather than a membership row. */
  viaAppAdmin: boolean;
}

export interface WorkspaceContext {
  user: AuthUser;
  workspace: WorkspaceInfo;
  membership: Membership;
}

export function isAppAdmin(user: Pick<AuthUser, "role"> | null | undefined): boolean {
  return user?.role === "admin";
}

/** Where a user may go: every workspace for the App Admin, otherwise their memberships. */
export interface WorkspaceDirectory {
  /** Workspaces the user may enter, oldest first, with the user's own membership role if any. */
  accessible(user: AuthUser): Promise<Array<WorkspaceInfo & { memberRole: WorkspaceRole | null }>>;
}

export const databaseWorkspaceDirectory: WorkspaceDirectory = {
  async accessible(user) {
    const memberships = await db
      .select({ workspaceId: schema.workspaceMembers.workspaceId, role: schema.workspaceMembers.role })
      .from(schema.workspaceMembers)
      .where(eq(schema.workspaceMembers.userId, user.id));
    const roles = new Map(memberships.map((row) => [row.workspaceId, isWorkspaceRole(row.role) ? row.role : "creator"] as const));
    const workspaceRows = isAppAdmin(user)
      ? await db.select().from(schema.workspaces).orderBy(asc(schema.workspaces.createdAt), asc(schema.workspaces.name))
      : roles.size
        ? await db.select().from(schema.workspaces).where(inArray(schema.workspaces.id, [...roles.keys()])).orderBy(asc(schema.workspaces.createdAt), asc(schema.workspaces.name))
        : [];
    return workspaceRows.map((row) => ({ id: row.id, name: row.name, slug: row.slug, memberRole: roles.get(row.id) ?? null }));
  },
};

export interface ResolvedWorkspace {
  workspace: WorkspaceInfo | null;
  membership: Membership | null;
  workspaces: Array<WorkspaceInfo & { role: WorkspaceRole }>;
  /** True when the cookie named a workspace the user may not (or no longer) enter. */
  cookieRejected: boolean;
}

/**
 * The active workspace for a request: the cookie's workspace when the user may enter it,
 * otherwise their first workspace; null when they have none.
 */
export async function resolveWorkspace(user: AuthUser, cookieValue: string | undefined, directory: WorkspaceDirectory = databaseWorkspaceDirectory): Promise<ResolvedWorkspace> {
  const accessible = await directory.accessible(user);
  const appAdmin = isAppAdmin(user);
  const workspaces = accessible.map(({ memberRole, ...info }) => ({ ...info, role: (appAdmin ? "admin" : memberRole ?? "creator") as WorkspaceRole }));
  const requested = cookieValue ? workspaces.find((workspace) => workspace.id === cookieValue) : undefined;
  const active = requested ?? workspaces[0] ?? null;
  if (!active) return { workspace: null, membership: null, workspaces, cookieRejected: Boolean(cookieValue) };
  const memberRole = accessible.find((workspace) => workspace.id === active.id)?.memberRole ?? null;
  return {
    workspace: { id: active.id, name: active.name, slug: active.slug },
    membership: { workspaceId: active.id, role: active.role, viaAppAdmin: appAdmin && memberRole !== "admin" },
    workspaces,
    cookieRejected: Boolean(cookieValue) && !requested,
  };
}

function fail(status: 401 | 403 | 404, code: string, message: string): never {
  throw error(status, { error: code, message } as App.Error);
}

function sessionUser(locals: unknown): AuthUser {
  const user = (locals as any)?.user as AuthUser | null | undefined;
  if (!user?.id) fail(401, "Unauthorized", "Silakan login terlebih dahulu");
  return user;
}

/** A signed-in user inside an active workspace (any role). */
export function requireWorkspace(locals: unknown): WorkspaceContext {
  const user = sessionUser(locals);
  const workspace = (locals as any)?.workspace as WorkspaceInfo | null | undefined;
  const membership = (locals as any)?.membership as Membership | null | undefined;
  if (!workspace || !membership || membership.workspaceId !== workspace.id) {
    fail(403, "NoWorkspace", "Akun Anda belum tergabung di workspace mana pun. Hubungi admin.");
  }
  return { user, workspace, membership };
}

/** Workspace admin (or the App Admin inside the workspace). */
export function requireWorkspaceAdmin(locals: unknown): WorkspaceContext {
  const context = requireWorkspace(locals);
  if (context.membership.role !== "admin") fail(403, "Forbidden", "Hanya admin workspace yang dapat mengubah pengaturan ini.");
  return context;
}

/** The App Admin (users.role "admin"), whatever the active workspace. */
export function requireAppAdmin(locals: unknown): AuthUser {
  const user = sessionUser(locals);
  if (!isAppAdmin(user)) fail(403, "Forbidden", "Hanya App Admin yang dapat melakukan ini.");
  return user;
}

export function canManageWorkspace(locals: unknown): boolean {
  return (locals as any)?.membership?.role === "admin";
}

/** Page loads: workspace admins only, everyone else goes to the dashboard. */
export function requireWorkspaceAdminPage(locals: unknown): WorkspaceContext {
  const context = requireWorkspace(locals);
  if (context.membership.role !== "admin") throw redirect(303, "/dashboard");
  return context;
}

/** Page loads: the App Admin only. */
export function requireAppAdminPage(locals: unknown): AuthUser {
  const user = (locals as any)?.user as AuthUser | null | undefined;
  if (!isAppAdmin(user)) throw redirect(303, "/dashboard");
  return user!;
}

// ---------------------------------------------------------------------------------------------
// Scoped lookups: an id from another workspace is indistinguishable from a missing one (404).

function notFound(what: string): never {
  fail(404, "NotFound", `${what} tidak ditemukan.`);
}

/**
 * A content of this workspace. One in Tempat sampah (0045) is "not found" unless the caller is the
 * trash itself (restore, delete for good): `{ deleted: "include" }` or `{ deleted: "only" }`.
 */
export async function contentInWorkspace(contentId: string, workspaceId: string, options: { deleted?: "exclude" | "include" | "only" } = {}) {
  const deleted = options.deleted ?? "exclude";
  const [content] = await db.select().from(schema.contents)
    .where(and(eq(schema.contents.id, contentId), eq(schema.contents.workspaceId, workspaceId))).limit(1);
  if (!content) return notFound("Konten");
  if (deleted === "exclude" && content.deletedAt) return notFound("Konten");
  if (deleted === "only" && !content.deletedAt) return notFound("Konten di Tempat sampah");
  return content;
}

/** Outputs, slides and renders of a content in Tempat sampah cannot be edited or rendered. */
const notTrashed = isNull(schema.contents.deletedAt);

export async function outputInWorkspace(outputId: string, workspaceId: string) {
  const [row] = await db.select({ output: schema.contentOutputs }).from(schema.contentOutputs)
    .innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
    .where(and(eq(schema.contentOutputs.id, outputId), eq(schema.contents.workspaceId, workspaceId), notTrashed)).limit(1);
  return row?.output ?? notFound("Output");
}

export async function slideInWorkspace(slideId: string, workspaceId: string) {
  const [row] = await db.select({ slide: schema.carouselSlides }).from(schema.carouselSlides)
    .innerJoin(schema.contentOutputs, eq(schema.contentOutputs.id, schema.carouselSlides.outputId))
    .innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
    .where(and(eq(schema.carouselSlides.id, slideId), eq(schema.contents.workspaceId, workspaceId), notTrashed)).limit(1);
  return row?.slide ?? notFound("Slide");
}

export async function renderInWorkspace(renderId: string, workspaceId: string) {
  const [row] = await db.select({ render: schema.renders }).from(schema.renders)
    .innerJoin(schema.contentOutputs, eq(schema.contentOutputs.id, schema.renders.outputId))
    .innerJoin(schema.contents, eq(schema.contents.id, schema.contentOutputs.contentId))
    .where(and(eq(schema.renders.id, renderId), eq(schema.contents.workspaceId, workspaceId), notTrashed)).limit(1);
  return row?.render ?? notFound("Render");
}

export async function assetInWorkspace(assetId: string, workspaceId: string) {
  const [row] = await db.select({ asset: schema.mediaAssets }).from(schema.mediaAssets)
    .innerJoin(schema.contents, eq(schema.contents.id, schema.mediaAssets.contentId))
    .where(and(eq(schema.mediaAssets.id, assetId), eq(schema.contents.workspaceId, workspaceId))).limit(1);
  return row?.asset ?? notFound("Aset");
}

export async function captionInWorkspace(captionId: string, workspaceId: string) {
  const [row] = await db.select({ caption: schema.captions }).from(schema.captions)
    .innerJoin(schema.contents, eq(schema.contents.id, schema.captions.contentId))
    .where(and(eq(schema.captions.id, captionId), eq(schema.contents.workspaceId, workspaceId))).limit(1);
  return row?.caption ?? notFound("Caption");
}

export async function publicationInWorkspace(publicationId: string, workspaceId: string) {
  const [row] = await db.select({ publication: schema.publications }).from(schema.publications)
    .innerJoin(schema.contents, eq(schema.contents.id, schema.publications.contentId))
    .where(and(eq(schema.publications.id, publicationId), eq(schema.contents.workspaceId, workspaceId))).limit(1);
  return row?.publication ?? notFound("Publikasi");
}

export async function captionProfileInWorkspace(profileId: string, workspaceId: string) {
  const [profile] = await db.select().from(schema.captionProfiles)
    .where(and(eq(schema.captionProfiles.id, profileId), eq(schema.captionProfiles.workspaceId, workspaceId))).limit(1);
  return profile ?? notFound("Caption profile");
}

export async function socialAccountInWorkspace(accountId: string, workspaceId: string) {
  const [account] = await db.select().from(schema.socialAccounts)
    .where(and(eq(schema.socialAccounts.id, accountId), eq(schema.socialAccounts.workspaceId, workspaceId))).limit(1);
  return account ?? notFound("Akun sosial");
}

/** A job of the active workspace; the App Admin may reach every job (including system jobs). */
export async function jobInScope(jobId: string, locals: unknown) {
  const { user, workspace } = requireWorkspaceOrAppAdmin(locals);
  const [job] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, jobId)).limit(1);
  if (!job || (!isAppAdmin(user) && job.workspaceId !== workspace?.id)) notFound("Job");
  return job;
}

/** The App Admin may act without an active workspace (e.g. before the first one exists). */
export function requireWorkspaceOrAppAdmin(locals: unknown): { user: AuthUser; workspace: WorkspaceInfo | null } {
  const user = sessionUser(locals);
  if (isAppAdmin(user)) return { user, workspace: ((locals as any)?.workspace as WorkspaceInfo | null) ?? null };
  return requireWorkspace(locals);
}
