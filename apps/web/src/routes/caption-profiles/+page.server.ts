import type { PageServerLoad } from "./$types";
import { db, schema } from "@ngomten/database";
import { asc, eq } from "drizzle-orm";
import { requireWorkspaceAdminPage } from "$lib/server/workspace";
import { loadCaptionStyle } from "$lib/server/caption-style";
import { workspaceCaptionRules, workspaceLearnedStyle } from "@ngomten/content-engine";
import { DEFAULT_BANNED_PHRASES } from "@ngomten/caption-engine";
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
  const { firstCaption, learnFromEdits } = await workspacePrefs(workspace.id);
  // Belajar dari hasil editan: what the next draft would take as examples, shown so it can be checked.
  const learned = await workspaceLearnedStyle(workspace.id).catch(() => null);
  const learning = { on: learnFromEdits, titles: (learned?.titles ?? []).slice(0, 5).map((item) => item.title), count: learned?.titles.length ?? 0 };
  return { profiles, captionStyle: await loadCaptionStyle(workspace.id), firstCaption, learning, presets, kinds, rules, defaultBanned: [...DEFAULT_BANNED_PHRASES] };
};
