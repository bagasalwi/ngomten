import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq, sql } from "drizzle-orm";
import { requireAdmin } from "$lib/server/auth";
import { isSameOrigin } from "$lib/server/users";
import { appAdminCount } from "$lib/server/user-directory";

/**
 * Make an account App Admin or take it back { appAdmin: boolean }. Not on yourself, and the app
 * always keeps one App Admin. The account's sessions end so the new role applies at once.
 */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  let actor;
  try { actor = await requireAdmin((locals as any).user || null); } catch { return json({ error: "Forbidden" }, { status: 403 }); }
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (typeof body?.appAdmin !== "boolean") return json({ error: "appAdmin harus true atau false." }, { status: 400 });
  if (params.id === actor.id) return json({ error: "Anda tidak bisa mengubah peran App Admin Anda sendiri." }, { status: 409 });
  const [target] = await db.select({ id: schema.users.id, name: schema.users.name, role: schema.users.role }).from(schema.users).where(eq(schema.users.id, params.id)).limit(1);
  if (!target) return json({ error: "Pengguna tidak ditemukan." }, { status: 404 });
  const next = body.appAdmin ? "admin" : "editor";
  if (target.role === next) return json({ user: { id: target.id, role: next } });
  if (!body.appAdmin && (await appAdminCount()) <= 1) return json({ error: "Aplikasi harus punya minimal satu App Admin." }, { status: 409 });
  await db.update(schema.users).set({ role: next, sessionVersion: sql.raw("session_version + 1"), updatedAt: new Date() }).where(eq(schema.users.id, target.id));
  await db.insert(schema.auditLogs).values({
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, eventType: body.appAdmin ? "user.app_admin_granted" : "user.app_admin_revoked",
    entityType: "user", entityId: target.id, actorId: actor.id, details: { name: target.name },
    // DB default is the server time (WIB); timestamps are UTC (drizzle).
    createdAt: new Date(),
  }).catch((error) => console.error("Audit log failed", error));
  return json({ user: { id: target.id, role: next } });
};
