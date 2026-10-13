/**
 * Mokultur's caption style as migration 0017 stores it (caption profile cap_prof_mokultur when
 * app_settings has no custom prompt), for caption tests that describe Mokultur's captions:
 * the exact prompt production sent before 0017, its disclaimer and trigger, plus the workspace
 * hashtag (#mokultur, from its slug) and brand category ("Know Your Culture").
 */
import fs from "node:fs";
import path from "node:path";
import type { CaptionProfileInput } from "../../packages/caption-engine/src";

const MIGRATION = path.resolve(import.meta.dir, "../../packages/database/drizzle/0017_workspace_brand.sql");

export function mokulturCaptionProfileFromMigration(): CaptionProfileInput & { trigger: string; disclaimer: string } {
  const sql = fs.readFileSync(MIGRATION, "utf8");
  const prompt = /ELSE '([\s\S]*?)'\n    END,/.exec(sql)?.[1];
  const disclaimer = /`cp`\.`disclaimer` = '([^']*)'/.exec(sql)?.[1];
  const trigger = /`cp`\.`trigger` = '([^']*)'/.exec(sql)?.[1];
  if (!prompt || !disclaimer || !trigger) throw new Error("Mokultur caption profile not found in 0017");
  return { systemPrompt: prompt, formatInstruction: "", styleInstruction: "", footerInstruction: "", disclaimer, trigger, language: "id" };
}

export const MOKULTUR_CAPTION_PROFILE = mokulturCaptionProfileFromMigration();
export const MOKULTUR_DISCLAIMER = MOKULTUR_CAPTION_PROFILE.disclaimer;
/** Spread into captionEngine.generateDetailed() input for a Mokultur content. */
export const MOKULTUR_CAPTION = { profile: MOKULTUR_CAPTION_PROFILE, brandHashtag: "#mokultur", brandCategory: "Know Your Culture" };
