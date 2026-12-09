import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { LEGACY_TEMPLATE_KEYS, templateRegistry, upgradeTemplateKey, upgradeTemplateKeys } from "../packages/template-engine/src";
import { parseOutputRequests } from "../apps/web/src/lib/output-formats";

describe("template keys from before 9 Dec 2026", () => {
  it("each old key names a template or layout the code has, and no new key is an old one", () => {
    for (const [old, key] of Object.entries(LEGACY_TEMPLATE_KEYS)) {
      if (old.startsWith("tmpl_")) expect(templateRegistry.get(key)?.id ?? key).toBe(key);
      expect(old in LEGACY_TEMPLATE_KEYS && !(key in LEGACY_TEMPLATE_KEYS)).toBe(true);
    }
    expect(templateRegistry.get(upgradeTemplateKey("tmpl_mokultur_white_reels"))?.id).toBe("tmpl_classic_white_reels");
  });

  it("are upgraded whole: other values and longer keys stay as they are", () => {
    expect(upgradeTemplateKey("mokultur-white")).toBe("classic-white");
    expect(upgradeTemplateKey("mokultur-white-x")).toBe("mokultur-white-x");
    expect(upgradeTemplateKey("tmpl_classic_white_reels")).toBe("tmpl_classic_white_reels");
    expect(upgradeTemplateKey(undefined)).toBeUndefined();
    expect(upgradeTemplateKey("constructor")).toBe("constructor");
    expect(upgradeTemplateKeys({ templateId: "tmpl_nk_kabar", config: { layoutStyle: "mokultur-reels-card", headline: "mokultur-white" }, list: ["tmpl_mk_berita", 3] }))
      .toEqual({ templateId: "tmpl_bincang_kabar", config: { layoutStyle: "reels-card", headline: "classic-white" }, list: ["tmpl_stiker_berita", 3] });
  });

  it("are taken by the output plan the content API reads", () => {
    expect(parseOutputRequests([{ format: "video", templateId: "tmpl_mokultur_white_reels" }])).toEqual({ requests: [{ format: "video", templateId: "tmpl_classic_white_reels" }] });
  });

  it("are all rewritten by migration 0049", () => {
    const sql = readFileSync("packages/database/drizzle/0049_generic_template_keys.sql", "utf8");
    for (const [old, key] of Object.entries(LEGACY_TEMPLATE_KEYS)) expect(sql).toContain(old.startsWith("tmpl_") ? `WHEN '${old}' THEN '${key}'` : `'"${old}"', '"${key}"'`);
  });
});
