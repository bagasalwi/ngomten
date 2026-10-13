import { json } from "@sveltejs/kit";
import { db, schema } from "@mokusocial/database";
import { and, asc, desc, eq, ne } from "drizzle-orm";
import { normalizeBrandKit, validateBrandKit, validateBrandKitName, type BrandKit, type BrandKitRecord } from "@mokusocial/template-engine";
import type { AuthUser } from "./auth";
import { canManageWorkspace } from "./workspace";
import { isSameOrigin } from "./users";

export interface BrandKitRow {
  id: string;
  name: string;
  isDefault: boolean;
  config: Record<string, any>;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Storage seam: the routes use the database, tests pass an in-memory store. */
export interface BrandKitStore {
  list(): Promise<BrandKitRow[]>;
  get(id: string): Promise<BrandKitRow | null>;
  insert(row: BrandKitRow): Promise<void>;
  update(id: string, patch: Partial<BrandKitRow>): Promise<void>;
  /** Clears isDefault on every kit except `keepId`. */
  clearDefault(keepId: string): Promise<void>;
  remove(id: string): Promise<void>;
}

/** One workspace's kits: a kit id from another workspace reads as missing (404). */
export function databaseBrandKitStore(workspaceId: string): BrandKitStore {
  const own = (id: string) => and(eq(schema.brandKits.workspaceId, workspaceId), eq(schema.brandKits.id, id));
  return {
    async list() {
      return await db.select().from(schema.brandKits).where(eq(schema.brandKits.workspaceId, workspaceId))
        .orderBy(desc(schema.brandKits.isDefault), asc(schema.brandKits.name)) as BrandKitRow[];
    },
    async get(id) {
      const [row] = await db.select().from(schema.brandKits).where(own(id)).limit(1);
      return (row as BrandKitRow) || null;
    },
    async insert(row) { await db.insert(schema.brandKits).values({ ...row, workspaceId }); },
    async update(id, patch) { await db.update(schema.brandKits).set(patch).where(own(id)); },
    // "Default" is per workspace: only this workspace's other kits lose it.
    async clearDefault(keepId) { await db.update(schema.brandKits).set({ isDefault: false }).where(and(eq(schema.brandKits.workspaceId, workspaceId), ne(schema.brandKits.id, keepId))); },
    async remove(id) { await db.delete(schema.brandKits).where(own(id)); },
  };
}

export function toBrandKitRecord(row: BrandKitRow): BrandKitRecord {
  return { id: row.id, name: row.name, isDefault: Boolean(row.isDefault), config: row.config as BrandKit, createdBy: row.createdBy, createdAt: row.createdAt, updatedAt: row.updatedAt };
}

type Parsed = { error: string } | { values: { name?: string; config?: BrandKit; isDefault?: boolean } };

/** Validates a create (all fields) or update (any subset) body. */
export function parseBrandKitBody(body: unknown, partial: boolean): Parsed {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Body harus berupa objek." };
  const input = body as Record<string, unknown>;
  const values: { name?: string; config?: BrandKit; isDefault?: boolean } = {};
  if (!partial || input.name !== undefined) {
    const issue = validateBrandKitName(input.name);
    if (issue) return { error: issue };
    values.name = String(input.name).trim();
  }
  if (!partial || input.config !== undefined) {
    const issue = validateBrandKit(input.config);
    if (issue) return { error: issue };
    values.config = normalizeBrandKit(input.config as BrandKit);
  }
  if (input.isDefault !== undefined) {
    if (typeof input.isDefault !== "boolean") return { error: "isDefault harus boolean." };
    values.isDefault = input.isDefault;
  }
  if (partial && !Object.keys(values).length) return { error: "Tidak ada perubahan." };
  return { values };
}

/** Same guard as the template default endpoint: workspace admins only, same-origin requests only. */
export async function guardBrandKitWrite(locals: unknown, request: Request, url: URL): Promise<{ user: AuthUser; workspaceId: string } | { response: Response }> {
  const user = (locals as any)?.user as AuthUser | null | undefined;
  if (!user?.id) return { response: json({ error: "Unauthorized" }, { status: 401 }) };
  const workspace = (locals as any)?.workspace;
  if (!workspace?.id) return { response: json({ error: "NoWorkspace", message: "Pilih workspace terlebih dahulu." }, { status: 403 }) };
  if (!canManageWorkspace(locals)) return { response: json({ error: "Hanya admin workspace yang dapat mengubah brand kit." }, { status: 403 }) };
  if (!isSameOrigin(request, url)) return { response: json({ error: "Invalid origin" }, { status: 403 }) };
  return { user, workspaceId: workspace.id };
}

export function brandKitService(store: BrandKitStore, now = () => new Date()) {
  return {
    async list(): Promise<BrandKitRecord[]> {
      return (await store.list()).map(toBrandKitRecord);
    },
    async create(body: unknown, userId: string | null): Promise<{ status: number; error?: string; kit?: BrandKitRecord }> {
      const parsed = parseBrandKitBody(body, false);
      if ("error" in parsed) return { status: 400, error: parsed.error };
      const at = now();
      const row: BrandKitRow = {
        id: `bk_${at.getTime()}_${Math.random().toString(36).slice(2, 8)}`,
        name: parsed.values.name!, isDefault: parsed.values.isDefault === true, config: parsed.values.config!,
        createdBy: userId, createdAt: at, updatedAt: at,
      };
      await store.insert(row);
      if (row.isDefault) await store.clearDefault(row.id);
      return { status: 201, kit: toBrandKitRecord(row) };
    },
    async update(id: string, body: unknown): Promise<{ status: number; error?: string; kit?: BrandKitRecord }> {
      const existing = await store.get(id);
      if (!existing) return { status: 404, error: "Brand kit tidak ditemukan." };
      const parsed = parseBrandKitBody(body, true);
      if ("error" in parsed) return { status: 400, error: parsed.error };
      const patch: Partial<BrandKitRow> = { ...parsed.values, updatedAt: now() };
      await store.update(id, patch);
      if (parsed.values.isDefault === true) await store.clearDefault(id);
      return { status: 200, kit: toBrandKitRecord({ ...existing, ...patch } as BrandKitRow) };
    },
    async remove(id: string): Promise<{ status: number; error?: string }> {
      const existing = await store.get(id);
      if (!existing) return { status: 404, error: "Brand kit tidak ditemukan." };
      await store.remove(id);
      return { status: 200 };
    },
  };
}
