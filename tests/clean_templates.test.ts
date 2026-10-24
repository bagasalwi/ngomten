import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { CLEAN_TEMPLATES, IMAGE_DESIGNS, getBuiltInTemplateDefaults, imageDesignForTemplate, renderImageSlideHtml, templatePreviewSample, templateRegistry, validateEditorialStyleOverrides } from "../packages/template-engine/src";

const style = (id: string) => { const d = getBuiltInTemplateDefaults(id) as any; return { ...d, ...(d.editorialStyle || {}) }; };
const render = (id: string, content: Record<string, any>, images: Record<string, string> = {}, extra: Record<string, any> = {}) =>
  renderImageSlideHtml({ design: "clean", slideType: "cover", content, images, style: style(id), logoUrl: "/logo.png", brand: { highlight: "#F1FF32" } as any, ...extra } as any);

describe("Kutipan + Gambar and Judul Foto", () => {
  it("are two 4:5 templates of the clean design, single or carousel, enabled for Mokultur by 0034", () => {
    expect(CLEAN_TEMPLATES.map((t) => t.id)).toEqual(["tmpl_mokultur_kutipan_gambar", "tmpl_mokultur_judul_foto"]);
    for (const t of CLEAN_TEMPLATES) {
      expect(imageDesignForTemplate(t.id)).toBe("clean");
      expect(templateRegistry.get(t.slug)?.dimensions).toEqual({ width: 1080, height: 1350 });
      expect(IMAGE_DESIGNS.find((d) => d.id === t.id)?.allowedModes).toEqual(["single", "carousel"]);
      expect(templateRegistry.createDefaultSlide(t.slug, "cover", 1).content?.badge).toBe("");
    }
    const sql = readFileSync("packages/database/drizzle/0034_mokultur_clean_templates.sql", "utf8");
    expect(sql).toContain("JOIN `workspaces` `w` ON `w`.`id` = 'ws_mokultur'");
  });

  it("Kutipan: the quote between curly marks with bold phrases, one or two framed pictures", () => {
    const one = render("tmpl_mokultur_kutipan_gambar", { title: "Kalau **deketnya gampang**, nanti **asingnya juga gampang.**" }, { primary: "/a.jpg" });
    expect(one).toContain('<span class="mark">“</span>Kalau <strong>deketnya gampang</strong>');
    expect(one).toContain('<span class="mark mark--close">”</span>');
    expect(one).toContain("font-family:'Plus Jakarta Sans'");
    expect(one).toContain('<div class="pics" style="position:relative">');
    const two = render("tmpl_mokultur_kutipan_gambar", { title: "“Sudah dikutip”" }, { primary: "/a.jpg", secondary: "/b.jpg" });
    expect(two).toContain('class="pics pics--two"');
    expect(two).toContain('src="/b.jpg"');
    expect(two).not.toContain('class="mark"');
    // Without a picture the quote stands alone.
    expect(render("tmpl_mokultur_kutipan_gambar", { title: "Hanya kutipan" })).not.toContain('class="pics');
    // In the editor an empty second picture is an add button, not a frame.
    const slots = render("tmpl_mokultur_kutipan_gambar", { title: "x" }, { primary: "/a.jpg" }, { imageSlots: true, slideId: "sld_1_1_ab" });
    expect(slots).toContain("ms-slot-add");
  });

  it("Judul Foto: the photo on top, the credit, a lead line and the headline with its highlight word", () => {
    const html = render("tmpl_mokultur_judul_foto", { title: "Punya Karier **Bagus**", subtitle: "Belajar dari Gye Su-Jeong…", source: "Foto: Instagram/sbsdrama.official" }, { primary: "/a.jpg" });
    expect(html).toContain('class="pic photo pic--top"');
    expect(html).toContain('<p class="credit">Foto: Instagram/sbsdrama.official</p>');
    expect(html).toContain('<p class="lead summary">Belajar dari Gye Su-Jeong…</p>');
    expect(html).toContain(".judul strong,.judul b{font-weight:800;color:#F1FF32}");
    expect(html).toContain('<img src="/logo.png"');
  });

  it("checks its style and shows its own samples in pickers", () => {
    expect(validateEditorialStyleOverrides({ cleanLayout: "judul-foto" } as any)).toBeNull();
    expect(validateEditorialStyleOverrides({ cleanLayout: "lain" } as any)).toBe("Tata letak tidak dikenal.");
    expect(templatePreviewSample("tmpl_mokultur_kutipan_gambar", { headline: "x", category: "KULTUR" }).category).toBe("");
    expect(templatePreviewSample("tmpl_mokultur_judul_foto", { headline: "x" }).headline).toContain("Karier");
  });

  it("draws a page nobody changed without override rules, and no category until one is typed", () => {
    const html = render("tmpl_mokultur_judul_foto", { title: "Judul", badge: "" }, { primary: "/a.jpg" });
    expect(html).not.toContain("!important");
    expect(html).not.toContain('class="tag');
    const tagged = render("tmpl_mokultur_kutipan_gambar", { title: "Kutipan", badge: "Kata Mereka" });
    expect(tagged).toContain('<span class="tag category">Kata Mereka</span>');
    // categoryVisible: false hides it without losing the text.
    expect(renderImageSlideHtml({ design: "clean", slideType: "cover", content: { title: "x", badge: "Karier" }, images: {}, style: { ...style("tmpl_mokultur_kutipan_gambar"), categoryVisible: false } } as any)).not.toContain('class="tag');
  });

  it("lets every text, the category, the logo, the picture and each element's place be changed", () => {
    const changed = renderImageSlideHtml({ design: "clean", slideType: "cover", content: { title: "Punya **Karier**", subtitle: "Lead", source: "Foto: X", badge: "Karier" }, images: { primary: "/a.jpg" }, logoUrl: "/logo.png", brand: { highlight: "#F1FF32" } as any,
      style: { ...style("tmpl_mokultur_judul_foto"),
        headline: { fontFamily: "georgia", fontSize: 90, fontWeight: 700, color: "#FF0000", textAlign: "center", emphasisColor: "#00FF00", letterSpacing: 0, lineHeight: 1.2 },
        summary: { fontFamily: "space-grotesk", fontSize: 40, color: "#EEEEEE" },
        source: { fontSize: 30, color: "#AAAAAA", textAlign: "left" },
        category: { backgroundColor: "#123456", color: "#FFFFFF", fontFamily: "archivo", backgroundRadius: 100 },
        backgroundColor: "#112233", logoScale: 1.5, logoPosition: "center", mediaSize: 80, gradientStrength: 30,
        elementOffsets: { logo: { x: 0, y: 54 }, text: { x: -108, y: 0 }, category: { x: 10, y: 0 }, source: { x: 0, y: -20 }, media: { x: 0, y: 27 } } } } as any);
    expect(changed).toContain(".quote,.judul{font-family:Georgia, 'Times New Roman', serif!important;font-size:calc(var(--k, 1) * 8.3333cqw)!important;font-weight:700!important;color:#FF0000!important;line-height:1.2!important;letter-spacing:0cqw!important;text-align:center!important}");
    expect(changed).toContain(".quote strong,.judul strong,.quote b,.judul b{color:#00FF00!important}");
    // Space Grotesk and Archivo travel with the document once they are used.
    expect(changed).toContain("font-family:'Space Grotesk'");
    expect(changed).toContain("@font-face{font-family:'Space Grotesk'");
    expect(changed).toContain("font-family:'Archivo'");
    expect(changed).toContain(".tag{font-family:Archivo, 'Arial Black', Arial, sans-serif!important;color:#FFFFFF!important;background:#123456!important;border-radius:999px!important}");
    expect(changed).toContain(".clean-kutipan,.clean-judul{background:#112233}");
    expect(changed).toContain(".logos{left:10cqw!important;right:10cqw;justify-content:center}");
    expect(changed).toContain(".pic--top{height:66.6667cqw}");
    expect(changed).toContain(".logos{translate:0cqw 5cqw!important}");
    expect(changed).toContain(".fitbox{translate:-10cqw 0cqw!important}");
    expect(changed).toContain(".pics,.pic--top,.fade{translate:0cqw 2.5cqw!important}");
    // The text follows the smaller photo up.
    expect(changed).toContain(`top:${+((720 - 240) / 10.8).toFixed(4)}cqw`);
    // "Tanpa logo" is logoVisible: false.
    expect(renderImageSlideHtml({ design: "clean", slideType: "cover", content: { title: "x" }, images: {}, logoUrl: "/logo.png", style: { ...style("tmpl_mokultur_kutipan_gambar"), logoVisible: false } } as any)).not.toContain('class="logos');
  });

  it("rounds the pictures of both layouts", () => {
    for (const id of ["tmpl_mokultur_kutipan_gambar", "tmpl_mokultur_judul_foto"]) {
      const html = renderImageSlideHtml({ design: "clean", slideType: "cover", content: { title: "x" }, images: { primary: "/a.jpg" }, style: { ...style(id), mediaRadius: 54 } } as any);
      expect(html).toContain(".pic{border-radius:5cqw}");
    }
    expect(render("tmpl_mokultur_kutipan_gambar", { title: "x" }, { primary: "/a.jpg" })).not.toContain("border-radius:5cqw");
  });

  it("checks the new keys", () => {
    expect(validateEditorialStyleOverrides({ elementOffsets: { logo: { x: 10, y: -20 } }, mediaSize: 120, mediaBorder: 0, categoryVisible: false } as any)).toBeNull();
    expect(validateEditorialStyleOverrides({ elementOffsets: { kepala: { x: 1 } } } as any)).toBe("Elemen tidak dikenal.");
    expect(validateEditorialStyleOverrides({ elementOffsets: { logo: { x: 5000 } } } as any)).toContain("maksimal");
    expect(validateEditorialStyleOverrides({ mediaSize: 10 } as any)).toContain("Ukuran gambar");
    expect(validateEditorialStyleOverrides({ headline: { fontFamily: "plus-jakarta-sans" } } as any)).toBeNull();
  });
});
