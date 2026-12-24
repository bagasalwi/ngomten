import { describe, expect, test } from "bun:test";
import baseline from "./fixtures/mokultur_brand_baseline.json";
import defaultsBaseline from "./fixtures/mokultur_template_defaults_baseline.json";
import { renderAll, sha256 } from "./helpers/record-mokultur-baseline";
import { withLegacyGoogleFonts, withWholeInter } from "./helpers/legacy-google-fonts";
import { mokulturBrandFromMigration, TEST_BRAND } from "./helpers/mokultur-brand";
import { normalizeBrand, EMPTY_BRAND, resolveTemplateConfig, templateSlug } from "../packages/template-engine/src";

/**
 * Mokultur renders identically with its workspace brand. The baseline holds the sha256 of 962
 * brand-dependent render inputs recorded from the hard-coded code before workspace brands (overlay
 * and page HTML with the embedded logo data, ffmpeg filters, ASS options). Mokultur's brand here is
 * read from migration 0017, so the stored values are what is proven. The fonts are self-hosted since
 * the baseline; withLegacyGoogleFonts maps their loading back to the recorded Google links.
 * 103 cases were taken again on 24 Dec 2026, each after putting the old value back gave the recorded
 * hash: Reels Card's new place (54, 420 px from the bottom instead of 245), Classic White's lighter
 * bold (18 Oct) and the app's new name in the render address (9 Dec).
 */
const mokultur = mokulturBrandFromMigration();
/** Drop each page once checked: editorial pages embed ~1.3 MB of fonts, and 962 flattened pages at once would not fit a small box. */
let released = 0;
function release(rendered: Record<string, string>, name: string) {
  delete rendered[name];
  if (++released % 100 === 0) Bun.gc(true);
}
/** Brand leaks: "mokultur"/"ngobrolin" outside template slugs, ignoring the Reels text-footer cases whose own input types "@mokultur". */
const leaksIn = (rendered: Record<string, string>) => Object.keys(rendered).filter((name) => {
  const html = rendered[name];
  release(rendered, name);
  return !/^reels\/[^/]+\/text\//.test(name) && /mokultur|ngobrolin/i.test(html.replace(/mokultur-(white|reels-card|music-lyrics|highlight)/g, ""));
});
const sorted = (value: any): any => Array.isArray(value) ? value.map(sorted) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map((k) => [k, sorted(value[k])])) : value;

describe("Mokultur render parity", () => {
  test("every recorded render input is byte-identical with Mokultur's brand from 0017", async () => {
    const rendered = await renderAll(mokultur);
    const expected = (baseline as any).cases as Record<string, { sha256: string; length: number }>;
    expect(Object.keys(rendered).sort()).toEqual(Object.keys(expected).sort());
    const mismatches = Object.entries(expected).filter(([name, { sha256: hash }]) => {
      const same = sha256(withLegacyGoogleFonts(withWholeInter(rendered[name]))) === hash;
      release(rendered, name);
      return !same;
    }).map(([name]) => name);
    expect(mismatches).toEqual([]);
    expect(Object.keys(expected).length).toBe(962);
  });

  test("new Mokultur outputs start from the same template defaults as before", () => {
    for (const [templateId, before] of Object.entries(defaultsBaseline as Record<string, unknown>)) {
      expect({ templateId, config: sorted(resolveTemplateConfig(templateSlug(templateId), undefined, undefined, mokultur)) }).toEqual({ templateId, config: before });
    }
  });
});

describe("other brands", () => {
  test("an empty brand renders no Mokultur logo, handle or text anywhere", async () => {
    const rendered = await renderAll(normalizeBrand(EMPTY_BRAND, "Media Baru"));
    expect(leaksIn(rendered)).toEqual([]);
  });

  test("a filled brand renders its own logos and handles and no Mokultur ones", async () => {
    const all = await renderAll(TEST_BRAND);
    const rendered = Object.fromEntries(["news/classic-white/dual/official-socials/html", "image/single-image/both-logos/full/client", "image/classic/socials/full/server", "reels/dual/official-socials/render",
      "news/split/empty-copy/html", "news/headline-top/empty-copy/html", "image/news-new/defaults/empty/server", "image/fact-card/defaults/empty/server"].map((name) => [name, all[name]]));
    expect(leaksIn(all)).toEqual([]);
    const main = Buffer.from((await import("./helpers/mokultur-brand")).TEST_BRAND_FILES["branding/ws_test_seputar/logo_main.svg"]).toString("base64");
    // Server renders embed the uploaded logo; previews link it.
    expect(rendered["news/classic-white/dual/official-socials/html"]).toContain(main);
    expect(rendered["image/single-image/both-logos/full/client"]).toContain("/api/storage/branding/ws_test_seputar/logo_second.svg");
    // No footer image: the social footer is drawn from the handles.
    expect(rendered["news/classic-white/dual/official-socials/html"]).toContain("@seputarotaku.test");
    expect(rendered["image/classic/socials/full/server"]).toContain("seputarotaku.test");
    expect(rendered["reels/dual/official-socials/render"]).toContain("@seputarotakuTV");
    // Brand texts.
    expect(rendered["news/split/empty-copy/html"]).toContain("SEPUTAROTAKU PERSPEKTIF");
    expect(rendered["news/headline-top/empty-copy/html"]).toContain("SEPUTAR NEWS");
    expect(rendered["image/news-new/defaults/empty/server"]).toContain("SEPUTAR NEWS");
    expect(rendered["image/fact-card/defaults/empty/server"]).toContain("OTAKU UPDATE");
  });
});
