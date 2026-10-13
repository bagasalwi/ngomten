import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { count, desc } from "drizzle-orm";
import { requireAdmin } from "$lib/server/auth";
import {
  USER_PUBLIC_FIELDS,
  findDuplicateUser,
  hasUnsupportedUserFields,
  isSameOrigin,
  validateUserInput,
} from "$lib/server/users";
import { membershipsByUser } from "$lib/server/workspace-admin";

function authError(error: unknown) {
  return error instanceof Error && error.message === "FORBIDDEN" ? json({ error: "Forbidden" }, { status: 403 }) : json({ error: "Unauthorized" }, { status: 401 });
}

export const GET: RequestHandler = async ({ locals, url }) => {
  try { await requireAdmin((locals as any).user || null); } catch (err) { return authError(err); }
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 25) || 25));
  const rows = await db.select(USER_PUBLIC_FIELDS)
    .from(schema.users).orderBy(desc(schema.users.createdAt)).limit(limit).offset((page - 1) * limit);
  const [{ total }] = await db.select({ total: count() }).from(schema.users);
  const memberships = await membershipsByUser(rows.map((row) => row.id));
  return json({ users: rows.map((row) => ({ ...row, memberships: memberships.get(row.id) ?? [] })), page, limit, total });
};

export const POST: RequestHandler = async ({ locals, request, url }) => {
  try { await requireAdmin((locals as any).user || null); } catch (err) { return authError(err); }
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Invalid input" }, { status: 400 });
  }
  if (hasUnsupportedUserFields(body)) return json({ error: "Unsupported user fields." }, { status: 400 });
  const { errors, values } = validateUserInput(body, true);
  if (Object.keys(errors).length) return json({ error: "Invalid input", fields: errors }, { status: 400 });
  const duplicate = await findDuplicateUser(values.username, values.email);
  if (duplicate.length) {
    const fields: Record<string, string> = {};
    if (duplicate.some((user) => user.username?.toLowerCase() === values.username.toLowerCase())) fields.username = "Username is already in use.";
    if (duplicate.some((user) => user.email.toLowerCase() === values.email.toLowerCase())) fields.email = "Email is already in use.";
    return json({ error: "Username or email is already in use.", fields }, { status: 409 });
  }
  try {
    const id = "usr_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
    const passwordHash = await Bun.password.hash(values.password, { algorithm: "argon2id" });
    const createdAt = new Date();
    await db.insert(schema.users).values({ id, name: values.name, username: values.username, email: values.email, passwordHash, role: "editor", createdAt });
    return json({ user: { id, name: values.name, username: values.username, email: values.email, role: "editor", createdAt } }, { status: 201 });
  } catch (err: any) {
    if (err?.code === "ER_DUP_ENTRY" || err?.cause?.code === "ER_DUP_ENTRY") return json({ error: "Username or email is already in use." }, { status: 409 });
    console.error("User creation failed", err);
    return json({ error: "Unable to create user." }, { status: 500 });
  }
};
