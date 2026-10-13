import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { adminGuard } from "$lib/server/auth";

export const PATCH: RequestHandler = async ({ params, request, locals }) => {
  const denied = await adminGuard(locals);
  if (denied) return denied;
  try {
    const body = await request.json();

    const [existing] = await db
      .select()
      .from(schema.captionProfiles)
      .where(eq(schema.captionProfiles.id, params.id))
      .limit(1);

    if (!existing) {
      return json({ error: "Caption profile not found" }, { status: 404 });
    }

    const updatedData: Partial<typeof schema.captionProfiles.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (body.name !== undefined) updatedData.name = String(body.name).trim();
    if (body.trigger !== undefined) updatedData.trigger = String(body.trigger).trim();
    if (body.description !== undefined) updatedData.description = String(body.description).trim();
    if (body.language !== undefined) updatedData.language = String(body.language).trim();
    if (body.systemPrompt !== undefined) updatedData.systemPrompt = String(body.systemPrompt);
    if (body.formatInstruction !== undefined) updatedData.formatInstruction = String(body.formatInstruction);
    if (body.styleInstruction !== undefined) updatedData.styleInstruction = String(body.styleInstruction);
    if (body.footerInstruction !== undefined) updatedData.footerInstruction = String(body.footerInstruction);
    if (body.isActive !== undefined) updatedData.isActive = Boolean(body.isActive);

    // Bump version if system prompt or rules changed
    if (
      body.systemPrompt !== undefined ||
      body.formatInstruction !== undefined ||
      body.styleInstruction !== undefined ||
      body.footerInstruction !== undefined
    ) {
      updatedData.version = (existing.version || 1) + 1;
    }

    await db
      .update(schema.captionProfiles)
      .set(updatedData)
      .where(eq(schema.captionProfiles.id, params.id));

    const [updated] = await db
      .select()
      .from(schema.captionProfiles)
      .where(eq(schema.captionProfiles.id, params.id));

    return json({ success: true, profile: updated });
  } catch (err: any) {
    console.error("Failed to update caption profile:", err);
    return json({ error: err.message || "Failed to update caption profile" }, { status: 500 });
  }
};

export const PUT: RequestHandler = PATCH;
