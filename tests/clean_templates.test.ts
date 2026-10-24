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
    expect(html).toContain('class="pic pic--top"');
    expect(html).toContain('<p class="credit">Foto: Instagram/sbsdrama.official</p>');
    expect(html).toContain('<p class="lead">Belajar dari Gye Su-Jeong…</p>');
    expect(html).toContain(".judul strong,.judul b{font-weight:800;color:#F1FF32}");
    expect(html).toContain('<img src="/logo.png"');
  });

  it("checks its style and shows its own samples in pickers", () => {
    expect(validateEditorialStyleOverrides({ cleanLayout: "judul-foto" } as any)).toBeNull();
    expect(validateEditorialStyleOverrides({ cleanLayout: "lain" } as any)).toBe("Tata letak tidak dikenal.");
    expect(templatePreviewSample("tmpl_mokultur_kutipan_gambar", { headline: "x", category: "KULTUR" }).category).toBe("");
    expect(templatePreviewSample("tmpl_mokultur_judul_foto", { headline: "x" }).headline).toContain("Karier");
  });
});
