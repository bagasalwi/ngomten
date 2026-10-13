import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db, schema } from "@mokusocial/database";
import { eq } from "drizzle-orm";
import { isSameOrigin } from "$lib/server/users";
import { requireWorkspaceAdmin } from "$lib/server/workspace";
import { activateCaptionProfile, starterCaptionProfileRow } from "$lib/server/caption-profiles";

/**
 * Workspace admins add a caption profile from the neutral starter (then edit it). It becomes the
 * active profile when the workspace has none active yet.
 */
export const POST: RequestHandler = async ({ locals, request, url }) => {
  const { workspace } = requireWorkspaceAdmin(locals);
  if (!isSameOrigin(request, url)) return json({ error: "Invalid origin" }, { status: 403 });
  const existing = await db.select({ id: schema.captionProfiles.id, slug: schema.captionProfiles.slug, isActive: schema.captionProfiles.isActive })
    .from(schema.captionProfiles).where(eq(schema.captionProfiles.workspaceId, workspace.id));
  const row = starterCaptionProfileRow(workspace.id);
  // Slugs are unique per workspace.
  const taken = new Set(existing.map((profile) => profile.slug));
  for (let n = 2; taken.has(row.slug!); n++) row.slug = `caption-standar-${n}`;
  row.isActive = !existing.some((profile) => profile.isActive);
  await db.insert(schema.captionProfiles).values(row);
  if (row.isActive) await activateCaptionProfile(workspace.id, row.id!);
  const [profile] = await db.select().from(schema.captionProfiles).where(eq(schema.captionProfiles.id, row.id!));
  return json({ profile }, { status: 201 });
};
