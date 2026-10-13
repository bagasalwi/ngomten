import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { requireAppAdmin } from "$lib/server/workspace";
import { validateBankName } from "$lib/server/template-bank";

/**
 * App Admin: rename a bank template or switch it on/off for every workspace. Switched off, no
 * workspace can choose it for new outputs (existing outputs keep rendering).
 */
export const PATCH: RequestHandler = async ({ locals, params, request, url }) => {
  requireAppAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Data tidak valid." }, { status: 400 });
  const updates: Partial<typeof schema.templates.$inferInsert> = { updatedAt: new Date() };
  if (body.isActive !== undefined) {
    if (typeof body.isActive !== "boolean") return json({ error: "isActive harus boolean." }, { status: 400 });
    updates.isActive = body.isActive;
  }
  if (body.name !== undefined) {
    const issue = validateBankName(body.name);
    if (issue) return json({ error: issue }, { status: 400 });
    updates.name = String(body.name).trim();
  }
  const [template] = await db.select({ id: schema.templates.id }).from(schema.templates).where(eq(schema.templates.id, params.id)).limit(1);
  if (!template) return json({ error: "Template tidak ditemukan." }, { status: 404 });
  await db.update(schema.templates).set(updates).where(eq(schema.templates.id, template.id));
  const [updated] = await db.select({ id: schema.templates.id, name: schema.templates.name, isActive: schema.templates.isActive }).from(schema.templates).where(eq(schema.templates.id, template.id)).limit(1);
  return json({ template: updated });
};
