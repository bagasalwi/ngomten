import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { captionProfileInWorkspace, requireWorkspaceAdmin } from "$lib/server/workspace";
import { activateCaptionProfile, validateCaptionProfileInput } from "$lib/server/caption-profiles";

/**
 * Workspace admins edit their workspace's caption profiles: prompt, format/style/footer
 * instructions, disclaimer, trigger and language. `isActive: true` makes it the profile caption
 * generation uses (the workspace's other profiles are switched off).
 */
export const PATCH: RequestHandler = async ({ params, request, locals, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const existing = await captionProfileInWorkspace(params.id, workspace.id);
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Data profil tidak valid." }, { status: 400 });
  const issue = validateCaptionProfileInput(body, true);
  if (issue) return json({ error: issue }, { status: 400 });

  const updatedData: Partial<typeof schema.captionProfiles.$inferInsert> = { updatedAt: new Date() };
  if (body.name !== undefined) updatedData.name = String(body.name).trim();
  if (body.trigger !== undefined) updatedData.trigger = String(body.trigger).trim();
  if (body.description !== undefined) updatedData.description = String(body.description).trim();
  if (body.language !== undefined) updatedData.language = String(body.language);
  if (body.systemPrompt !== undefined) updatedData.systemPrompt = String(body.systemPrompt);
  if (body.formatInstruction !== undefined) updatedData.formatInstruction = String(body.formatInstruction);
  if (body.styleInstruction !== undefined) updatedData.styleInstruction = String(body.styleInstruction);
  if (body.footerInstruction !== undefined) updatedData.footerInstruction = String(body.footerInstruction);
  if (body.disclaimer !== undefined) updatedData.disclaimer = String(body.disclaimer).trim();
  if (body.isActive !== undefined) updatedData.isActive = body.isActive;

  // A new version whenever what is sent to the AI changes (captions record the version they used).
  const promptKeys = ["systemPrompt", "formatInstruction", "styleInstruction", "footerInstruction", "disclaimer", "language"] as const;
  if (promptKeys.some((key) => body[key] !== undefined && body[key] !== (existing as any)[key])) {
    updatedData.version = (existing.version || 1) + 1;
  }

  try {
    await db.update(schema.captionProfiles).set(updatedData).where(eq(schema.captionProfiles.id, existing.id));
    if (body.isActive === true) await activateCaptionProfile(workspace.id, existing.id);
    const [updated] = await db.select().from(schema.captionProfiles).where(eq(schema.captionProfiles.id, existing.id));
    return json({ success: true, profile: updated });
  } catch (err: any) {
    console.error("Failed to update caption profile:", err);
    return json({ error: "Profil caption gagal disimpan." }, { status: 500 });
  }
};

export const PUT: RequestHandler = PATCH;
