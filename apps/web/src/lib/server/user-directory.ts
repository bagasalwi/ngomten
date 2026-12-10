/** The App Admin's user directory (/users): search, role filter with counts, pages. */
import { db, schema } from "@ngomten/database";
import { and, count, desc, eq, inArray, isNotNull, ne, sql, type SQL } from "drizzle-orm";
import { USER_PUBLIC_FIELDS } from "./users";
import { membershipsByUser } from "./workspace-admin";

/**
 * The tier a user sits in: App Admin (users.role "admin", the whole app), Admin workspace (admin
 * of at least one workspace), Creator (member, never admin), or no workspace yet.
 */
export type UserTier = "app-admin" | "workspace-admin" | "creator" | "none";
export const USER_TIERS: UserTier[] = ["app-admin", "workspace-admin", "creator", "none"];
export const parseTier = (value: string | null): UserTier | "all" => (USER_TIERS.includes(value as UserTier) ? (value as UserTier) : "all");

const isAdminMember = sql`exists (select 1 from ${schema.workspaceMembers} m where m.user_id = ${schema.users.id} and m.role = 'admin')`;
const isMember = sql`exists (select 1 from ${schema.workspaceMembers} m where m.user_id = ${schema.users.id})`;
const notAppAdmin = ne(schema.users.role, "admin");

export function tierCondition(tier: UserTier): SQL | undefined {
  if (tier === "app-admin") return eq(schema.users.role, "admin");
  if (tier === "workspace-admin") return and(notAppAdmin, isAdminMember);
  if (tier === "creator") return and(notAppAdmin, isMember, sql`not ${isAdminMember}`);
  return and(notAppAdmin, sql`not ${isMember}`);
}

export async function listUsers({ q = "", tier = "all", page = 1, limit = 25 }: { q?: string; tier?: UserTier | "all"; page?: number; limit?: number }) {
  const term = q.trim().slice(0, 120);
  const pattern = `%${term.replace(/[!%_]/g, (ch) => `!${ch}`)}%`;
  const search = term ? sql`(${schema.users.name} like ${pattern} escape '!' or ${schema.users.email} like ${pattern} escape '!' or ${schema.users.username} like ${pattern} escape '!')` : undefined;
  const where = and(search, tier === "all" ? undefined : tierCondition(tier));
  const safeLimit = Math.min(100, Math.max(1, limit));
  const safePage = Math.max(1, page);
  const rows = await db.select(USER_PUBLIC_FIELDS).from(schema.users).where(where)
    .orderBy(desc(schema.users.createdAt)).limit(safeLimit).offset((safePage - 1) * safeLimit);
  const [{ total }] = await db.select({ total: count() }).from(schema.users).where(where);
  const counts = Object.fromEntries(await Promise.all(USER_TIERS.map(async (key) => {
    const [row] = await db.select({ total: count() }).from(schema.users).where(and(search, tierCondition(key)));
    return [key, Number(row?.total ?? 0)];
  }))) as Record<UserTier, number>;
  const memberships = await membershipsByUser(rows.map((row) => row.id));
  // 0050: who has two-step verification on (the App Admin can turn it off for a locked-out person).
  const twoFactor = new Set(rows.length
    ? (await db.select({ userId: schema.userTwoFactor.userId }).from(schema.userTwoFactor)
      .where(and(inArray(schema.userTwoFactor.userId, rows.map((row) => row.id)), isNotNull(schema.userTwoFactor.enabledAt))).catch(() => [])).map((row) => row.userId)
    : []);
  const users = rows.map((row) => {
    const list = memberships.get(row.id) ?? [];
    const tier: UserTier = row.role === "admin" ? "app-admin" : list.some((m) => m.role === "admin") ? "workspace-admin" : list.length ? "creator" : "none";
    return { ...row, memberships: list, tier, twoFactor: twoFactor.has(row.id) };
  });
  return { users, total: Number(total), page: safePage, limit: safeLimit, counts: { ...counts, all: USER_TIERS.reduce((sum, key) => sum + counts[key], 0) } };
}

export async function appAdminCount(): Promise<number> {
  const [row] = await db.select({ total: count() }).from(schema.users).where(eq(schema.users.role, "admin"));
  return Number(row?.total ?? 0);
}

/** The ids of one tier (tests run it on SQLite). */
export const tierQuery = (tier: UserTier) => db.select({ id: schema.users.id }).from(schema.users).where(tierCondition(tier));
