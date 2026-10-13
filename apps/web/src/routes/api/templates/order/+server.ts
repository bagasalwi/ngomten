import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { and, eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";

/** Workspace admins order their templates (the order every template picker shows). */
export const PUT: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const ids = body?.templateIds;
  if (!Array.isArray(ids) || ids.length > 200 || ids.some((id) => typeof id !== "string") || new Set(ids).size !== ids.length) {
    return json({ error: "Urutan template tidak valid." }, { status: 400 });
  }
  const now = new Date();
  for (const [index, templateId] of (ids as string[]).entries()) {
    await db.update(schema.workspaceTemplates).set({ sort: index, updatedAt: now })
      .where(and(eq(schema.workspaceTemplates.workspaceId, workspace.id), eq(schema.workspaceTemplates.templateId, templateId)));
  }
  return json({ templateIds: ids });
};
