import type { PageServerLoad } from "./$types";
import { db, schema } from "@mokusocial/database";
import { asc, eq } from "drizzle-orm";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";
import { loadCaptionStyle } from "$lib/server/caption-style";
import { workspaceCaptionRules } from "@mokusocial/content-engine";
import { DEFAULT_BANNED_PHRASES } from "@mokusocial/caption-engine";
import { workspacePrefs } from "$lib/server/workspace-prefs";

/** Workspace admins: this workspace's caption profiles, oldest first (generation uses the oldest active one). */
export const load: PageServerLoad = async ({ locals }) => {
  const { workspace } = requireWorkspaceAdminPage(locals);
  const profiles = await db.select().from(schema.captionProfiles).where(eq(schema.captionProfiles.workspaceId, workspace.id))
    .orderBy(asc(schema.captionProfiles.createdAt), asc(schema.captionProfiles.id));
  // "Ingat gaya ini": the caption panel's remembered tones, length and notes (shown and editable here).
  // Tipe konten presets and the style rules (banned phrases, approved examples), per workspace.
  const { presets, kinds, rules } = await workspaceCaptionRules(workspace.id);
  // Caption pertama: the first caption is picked automatically, or its three options are shown to pick from.
  const { firstCaption } = await workspacePrefs(workspace.id);
  return { profiles, captionStyle: await loadCaptionStyle(workspace.id), firstCaption, presets, kinds, rules, defaultBanned: [...DEFAULT_BANNED_PHRASES] };
};
