import { describe, expect, it } from "bun:test";
import { withCurrentTemplateKeys } from "./helpers/legacy-sql";
import { readFileSync } from "node:fs";
import {
  EASY_IMAGE_TEMPLATES, IMAGE_DESIGNS, STIKER_TEMPLATES, getBuiltInTemplateDefaults, imageDesignForTemplate, isReelsCoverTemplate,
  stikerCarouselSlides, stikerScore, stikerVerdict, reelsCoverDesign, reelsCoverHtml, reelsCoverStyle, renderImageSlideHtml,
  resolveStikerStyle, templateRegistry, validateEditorialStyleOverrides, stikerTextDefaults, normalizeBrand,
} from "../packages/template-engine/src";
import { validateCoverConfig, resolveCoverConfig } from "../packages/shared/src/output-cover";

const style = (id: string) => { const d = getBuiltInTemplateDefaults(id) as any; return { ...d, ...(d.editorialStyle || {}) }; };
const render = (id: string, slideType: string, content: Record<string, any>, extra: Record<string, any> = {}, input: Record<string, any> = { logoUrl: "/logo.png" }) =>
  renderImageSlideHtml({ design: "stiker", slideType, content, images: { primary: "/photo.jpg" }, style: { ...style(id), ...extra }, ...input } as any);

describe("Stiker kit templates", () => {
  it("are five 3:4 / 9:16 templates of their own design, registered with their canvas", () => {
    expect(STIKER_TEMPLATES.map((t) => t.id)).toEqual(["tmpl_stiker_berita", "tmpl_stiker_kyc", "tmpl_stiker_ulasan", "tmpl_stiker_hottake", "tmpl_stiker_reels_cover"]);
    for (const t of STIKER_TEMPLATES) {
      expect(imageDesignForTemplate(t.id)).toBe("stiker");
      expect(templateRegistry.get(t.slug)?.dimensions).toEqual(t.layout === "reels" ? { width: 1080, height: 1920 } : { width: 1080, height: 1440 });
      expect((getBuiltInTemplateDefaults(t.id) as any).editorialStyle.mkLayout).toBe(t.layout);
    }
    // The Reels cover is a cover design, never an image post.
    expect(isReelsCoverTemplate("tmpl_stiker_reels_cover")).toBe(true);
    expect(EASY_IMAGE_TEMPLATES.some((t) => t.id === "tmpl_stiker_reels_cover")).toBe(false);
    expect(IMAGE_DESIGNS.find((t) => t.id === "tmpl_stiker_kyc")?.allowedModes).toEqual(["carousel"]);
    expect(stikerCarouselSlides("kyc")).toEqual(["cover", "textImage", "textImage", "textImage", "textImage", "closing"]);
    // The badge is a score, an episode number or a tag label: new pages start without the "KULTUR" seed.
    expect(templateRegistry.createDefaultSlide("stiker-ulasan", "cover", 1).content?.badge).toBe("");
  });

  it("goes in the bank only: the migration enables it for no workspace", () => {
    // 0033 wrote the kit under its first keys and names; 0049 gave it the current ones.
    const sql = withCurrentTemplateKeys(readFileSync("packages/database/drizzle/0033_mokultur_kit_templates.sql", "utf8"));
    for (const t of STIKER_TEMPLATES) expect(sql).toMatch(new RegExp(`'${t.id}', '[^']+', '${t.slug}'`));
    const renamed = readFileSync("packages/database/drizzle/0049_generic_template_keys.sql", "utf8");
    for (const t of STIKER_TEMPLATES) expect(renamed).toContain(`WHEN '${t.id}' THEN '${t.name}'`);
    expect(sql).not.toMatch(/INSERT IGNORE INTO `workspace_templates`/);
  });

  it("keeps the logo slot, one rubrik tag and the kit's colours and type", () => {
    const html = render("tmpl_stiker_berita", "cover", { title: "Season 2 **Frieren** diumumkan", subtitle: "Konteks.", source: "Crunchyroll · 24 Okt", badge: "Rumor" });
    expect(html).toContain('data-design="stiker"');
    expect(html).toContain("font-family:'Archivo'");
    expect(html).toContain('class="logo" src="/logo.png"');
    expect(html).toContain('>Berita <span class="no">Rumor</span></span>');
    expect(html).toContain("<strong>Frieren</strong>");
    expect(html).toContain("background:#EEFF33;color:#141414;padding:0 .14em");
    expect(html).toContain("Sumber: Crunchyroll · 24 Okt");
    // KYC: the episode in the tag, the key phrase in italic; isi pages show their position.
    const kyc = render("tmpl_stiker_kyc", "cover", { title: "Kenapa **cosplay** populer?", badge: "12" });
    expect(kyc).toContain('Tahukah Kamu <span class="no">#12</span>');
    expect(kyc).toContain("font-style:italic;font-weight:900;background:none");
    const isi = renderImageSlideHtml({ design: "stiker", slideType: "textImage", content: { heading: "Comiket", body: "Isi" }, images: { primary: "/p.jpg" }, style: style("tmpl_stiker_kyc"), slideNumber: 3, slideCount: 6 } as any);
    expect(isi).toContain(">3/6</span>");
    expect(isi).toContain('<span class="nomor">2</span>');
    expect(isi).toContain('class="geser"');
    const last = renderImageSlideHtml({ design: "stiker", slideType: "closing", content: { cta: "", handle: "" }, images: {}, style: style("tmpl_stiker_kyc"), slideNumber: 6, slideCount: 6 } as any);
    // The default call to action names the brand's Instagram, or none.
    expect(last).toContain("Follow kami");
    const branded = renderImageSlideHtml({ design: "stiker", slideType: "closing", content: { cta: "", handle: "" }, images: {}, brand: normalizeBrand({ instagram: "@mokultur" }, "Mokultur"), style: style("tmpl_stiker_kyc"), slideNumber: 6, slideCount: 6 } as any);
    expect(branded).toContain("Follow @mokultur");
    expect(last).not.toContain('class="geser"');
  });

  it("draws Ulasan's score and chips and Hot Take's claim on tinta", () => {
    expect(stikerScore("8.5")).toBe("8,5/10");
    expect(stikerScore("9/10")).toBe("9/10");
    expect(stikerVerdict("Wajib tonton.\n+ Animasi\n+ Musik\n– Lambat")).toEqual({ verdict: "Wajib tonton.", pros: ["Animasi", "Musik"], cons: ["Lambat"] });
    const ulasan = render("tmpl_stiker_ulasan", "cover", { title: "Frieren", subtitle: "Wajib tonton.\n+ Animasi\n- Lambat", badge: "8.5", source: "Netflix" });
    expect(ulasan).toContain(">8,5/10</span>");
    expect(ulasan).toContain('<span class="chip">+ Animasi</span>');
    expect(ulasan).toContain('<span class="chip chip--minus">– Lambat</span>');
    const hot = render("tmpl_stiker_hottake", "cover", { title: "Opini panas", subtitle: "Alasan.", source: "" });
    expect(hot).toContain("background:#141414;color:#F6F5EE");
    expect(hot).toContain("“Opini panas”");
    expect(hot).toContain("Setuju? Tulis di komentar");
  });

  it("draws the workspace's own logo: its dark version on a photo or tinta, none without a logo", () => {
    const brand = normalizeBrand({ primaryLogoUrl: "/api/storage/branding/ws_toko/logo.png", primaryLogoDarkUrl: "/api/storage/branding/ws_toko/logo-dark.png" }, "Toko");
    const logoSrc = (html: string) => html.match(/<img class="logo" src="([^"]+)"/)?.[1];
    expect(logoSrc(render("tmpl_stiker_berita", "textImage", { title: "x" }, {}, { logoUrl: "/logo.png", brand }))).toBe("/logo.png");
    expect(logoSrc(render("tmpl_stiker_ulasan", "cover", { title: "x" }, {}, { logoUrl: "/logo.png", brand }))).toBe("/api/storage/branding/ws_toko/logo-dark.png");
    expect(logoSrc(render("tmpl_stiker_hottake", "cover", { title: "x" }, {}, { logoUrl: "/logo.png", brand }))).toBe("/api/storage/branding/ws_toko/logo-dark.png");
    expect(logoSrc(render("tmpl_stiker_berita", "textImage", { title: "x" }, { mkLogo: "putih" }, { logoUrl: "/logo.png", brand }))).toBe("/api/storage/branding/ws_toko/logo-dark.png");
    expect(logoSrc(render("tmpl_stiker_ulasan", "cover", { title: "x" }, { mkLogo: "utama" }, { logoUrl: "/logo.png", brand }))).toBe("/logo.png");
    expect(render("tmpl_stiker_berita", "cover", { title: "x" }, {}, {})).not.toContain('class="logo"');
  });

  it("checks its page style", () => {
    expect(validateEditorialStyleOverrides({ mkRubrik: "kolab", mkTheme: "tinta", mkLogo: "brand", mkEmphasis: "italic" } as any)).toBeNull();
    expect(validateEditorialStyleOverrides({ mkRubrik: "gosip" } as any)).toBe("Rubrik Stiker tidak dikenal.");
    expect(resolveStikerStyle({ mkLayout: "hottake", mkTheme: "kertas" }).theme).toBe("tinta");
    expect(resolveStikerStyle({ mkLayout: "ulasan" }).logo).toBe("brand");
  });

  it("makes the Reels cover in the cover picker with its rubrik", () => {
    expect(reelsCoverDesign("tmpl_stiker_reels_cover")).toBe("stiker");
    expect(reelsCoverDesign("tmpl_bincang_reels_review")).toBe("bincang");
    expect(reelsCoverStyle("tmpl_stiker_reels_cover", "kolab").mkRubrik).toBe("kolab");
    const html = reelsCoverHtml({ templateId: "tmpl_stiker_reels_cover", title: "COMIFURO", subtitle: "side quest hari ini", badge: "Diskon 20%", rubrik: "kolab", imageUrl: "/f.jpg", logoUrl: "/logo.png" });
    expect(html).toContain("aspect-ratio:1080/1920");
    expect(html).toContain('class="logo logo--reels"');
    expect(html).toContain('class="tag category tag--kolab"');
    expect(validateCoverConfig({ mode: "design", templateId: "tmpl_stiker_reels_cover", rubrik: "kolab" })).toBeNull();
    expect(validateCoverConfig({ mode: "design", templateId: "tmpl_stiker_reels_cover", rubrik: "gosip" })).toBe("Rubrik cover tidak dikenal.");
    expect(resolveCoverConfig({ mode: "design", templateId: "tmpl_stiker_reels_cover", rubrik: "ulasan" }).rubrik).toBe("ulasan");
  });

  it("renames, recolours or hides the rubrik tag and restyles the page without touching untouched pages", () => {
    const plain = render("tmpl_stiker_berita", "cover", { title: "Judul", badge: "" });
    expect(plain).not.toMatch(/\.hl\{|\.tag:not|translate:|main\{background:#/);
    const html = render("tmpl_stiker_berita", "cover", { title: "Judul **ini**", subtitle: "Isi", source: "Sumber X", badge: "" }, {
      mkRubrikName: "Rilis", category: { backgroundColor: "#FF0000", color: "#FFFFFF", fontSize: 30 },
      headline: { fontFamily: "plus-jakarta-sans", fontSize: 80, emphasisBackgroundColor: "#00FFFF" }, summary: { color: "#000000" }, source: { fontSize: 30 },
      backgroundColor: "#222222", logoScale: 1.2, logoPosition: "right", mediaSize: 90, elementOffsets: { category: { x: 0, y: 1080 }, text: { x: 0, y: -54 } },
    });
    expect(html).toContain('class="tag category" style="background:#EEFF33">Rilis</span>');
    expect(html).toContain(".tag:not(.tag--posisi){color:#FFFFFF!important;background:#FF0000!important}".replace("color:#FFFFFF!important;", "font-size:2.7778cqw!important;color:#FFFFFF!important;"));
    expect(html).toContain(".hl{font-family:'Plus Jakarta Sans', Inter, Arial, sans-serif!important;font-size:calc(var(--k, 1) * 7.4074cqw)!important}");
    expect(html).toContain(".hl strong,.hl b{background:#00FFFF!important}");
    expect(html).toContain("@font-face{font-family:'Plus Jakarta Sans'");
    expect(html).toContain("main{background:#222222}");
    expect(html).toContain(".logo{left:auto!important;right:7.4074cqw}");
    expect(html).toContain(".kartu,main>.photo{scale:0.9}");
    expect(html).toContain(".tag:not(.tag--posisi){translate:0cqw 100cqw!important}");
    expect(html).toContain(".fitbox,.cta-slot{translate:0cqw -5cqw!important}");
    expect(render("tmpl_stiker_kyc", "cover", { title: "x" }, { mediaRadius: 0 })).toContain(".kartu,main>.photo{border-radius:0cqw}");
    expect(render("tmpl_stiker_berita", "cover", { title: "x" }, { mediaRadius: 108 })).toContain(".kartu,main>.photo{border-radius:9.2593cqw}");
    expect(render("tmpl_stiker_kyc", "cover", { title: "x" })).not.toContain(".kartu,main>.photo{border-radius");
    const hidden = render("tmpl_stiker_berita", "cover", { title: "Judul" }, { categoryVisible: false, logoVisible: false });
    expect(hidden).not.toContain('class="tag');
    expect(hidden).not.toContain('class="logo"');
    // The editor's starting values are the kit's own type and colours.
    expect(stikerTextDefaults(style("tmpl_stiker_kyc"), "kyc", "textImage").headline).toMatchObject({ fontFamily: "archivo", fontSize: 56, fontWeight: 800 });
    expect(stikerTextDefaults(style("tmpl_stiker_hottake"), "hottake").headline.color).toBe("#141414");
  });
});
