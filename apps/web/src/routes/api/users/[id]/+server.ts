import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@ngomten/database";
import { eq, sql } from "drizzle-orm";
import { requireAdmin } from "$lib/server/auth";
import {
  USER_PUBLIC_FIELDS,
  findDuplicateUser,
  hasUnsupportedUserFields,
  isSameOrigin,
  validateUserInput,
} from "$lib/server/users";

function authError(error: unknown) {
  return error instanceof Error && error.message === "FORBIDDEN"
    ? json({ error: "Forbidden" }, { status: 403 })
    : json({ error: "Unauthorized" }, { status: 401 });
}

export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  let currentUser;
  try {
    currentUser = await requireAdmin((locals as any).user || null);
  } catch (error) {
    return authError(error);
  }

  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Invalid input" }, { status: 400 });
  }
  if (hasUnsupportedUserFields(body)) {
    return json({ error: "Unsupported user fields." }, { status: 400 });
  }

  const [target] = await db.select().from(schema.users).where(eq(schema.users.id, params.id)).limit(1);
  if (!target) return json({ error: "Pengguna tidak ditemukan." }, { status: 404 });

  const { errors, values } = validateUserInput(body, false);
  if (Object.keys(errors).length) {
    return json({ error: "Periksa kembali isian yang ditandai.", fields: errors }, { status: 400 });
  }

  const duplicate = await findDuplicateUser(values.username, values.email, target.id);
  if (duplicate.length) {
    const fields: Record<string, string> = {};
    if (duplicate.some((user) => user.username?.toLowerCase() === values.username.toLowerCase())) fields.username = "Username sudah dipakai.";
    if (duplicate.some((user) => user.email.toLowerCase() === values.email.toLowerCase())) fields.email = "Email sudah dipakai.";
    return json({ error: "Username atau email sudah dipakai.", fields }, { status: 409 });
  }

  try {
    const updates: Record<string, unknown> = {
      name: values.name,
      username: values.username,
      email: values.email,
      updatedAt: new Date(),
    };
    const passwordChanged = Boolean(values.password);
    if (passwordChanged) {
      updates.passwordHash = await Bun.password.hash(values.password, { algorithm: "argon2id" });
      updates.sessionVersion = sql.raw("session_version + 1");
      // Someone else's password set by the App Admin is temporary; their own is not.
      updates.mustChangePassword = target.id !== currentUser.id;
    }

    await db.update(schema.users).set(updates).where(eq(schema.users.id, target.id));
    const [updated] = await db.select(USER_PUBLIC_FIELDS).from(schema.users).where(eq(schema.users.id, target.id)).limit(1);
    return json({
      user: updated,
      sessionRevoked: passwordChanged && currentUser.id === target.id,
    });
  } catch (error: any) {
    if (error?.code === "ER_DUP_ENTRY" || error?.cause?.code === "ER_DUP_ENTRY") {
      return json({ error: "Username atau email sudah dipakai." }, { status: 409 });
    }
    console.error("User update failed", error);
    return json({ error: "Perubahan gagal disimpan. Coba lagi." }, { status: 500 });
  }
};

export const DELETE: RequestHandler = async ({ locals, params, request, url }) => {
  let currentUser;
  try {
    currentUser = await requireAdmin((locals as any).user || null);
  } catch (error) {
    return authError(error);
  }

  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const [target] = await db
    .select({ id: schema.users.id, name: schema.users.name, role: schema.users.role })
    .from(schema.users)
    .where(eq(schema.users.id, params.id))
    .limit(1);
  if (!target) return json({ error: "Pengguna tidak ditemukan." }, { status: 404 });
  if (target.id === currentUser.id) return json({ error: "Anda tidak bisa menghapus akun Anda sendiri." }, { status: 409 });
  if (target.role !== "editor") return json({ error: "Akun App Admin tidak bisa dihapus. Cabut App Admin dulu." }, { status: 409 });

  await db.delete(schema.users).where(eq(schema.users.id, target.id));
  return json({ success: true, id: target.id, name: target.name });
};
