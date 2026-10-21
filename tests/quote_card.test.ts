import { expect, test } from "bun:test";
import { EMPTY_BRAND } from "../packages/template-engine/src/brand";
import { withSpaceGrotesk } from "../packages/template-engine/src/editorial-style";
import { applyBrandKit, DEFAULT_BRAND_KIT, EDITORIAL_FONT_OPTIONS, editorialFontCss, EASY_IMAGE_TEMPLATES, getBuiltInTemplateDefaults, imageDesignForTemplate, renderImageSlideHtml, renderQuoteCardHtml, resolveEditorialStyles, templateRegistry } from "../packages/template-engine/src/index";

test("Kutipan terdaftar sebagai desain gambar quote-card untuk satu gambar", () => {
  expect(imageDesignForTemplate("tmpl_mokultur_quote_card")).toBe("quote-card");
  expect(templateRegistry.get("mokultur-quote-card")?.slideTypes?.cover).toBeDefined();
  expect(EASY_IMAGE_TEMPLATES.some((template) => template.id === "tmpl_mokultur_quote_card")).toBe(true);
  expect(getBuiltInTemplateDefaults("mokultur-quote-card")).toMatchObject({ width: 1080, height: 1350, aspectRatio: "4:5" });
});

test("render: tanda kutip, kutipan (judul), label sumber, footer; input di-escape", () => {
  const html = renderQuoteCardHtml({ design: "quote-card" as any, headline: "Santai **saja** <script>", source: "Via <i>Interview</i>", imageUrl: "/x.jpg", style: {}, brand: { ...EMPTY_BRAND, instagram: "mokultur" } });
  expect(html).toContain('data-design="quote-card"');
  expect(html).toContain("&#8220;");
  expect(html).toContain("<strong>saja</strong>");
  expect(html).not.toContain("<script> ");
  expect(html).toContain('class="source">Via &lt;i&gt;Interview&lt;/i&gt;');
  expect(html).toContain('class="bar"');
  // No source, no tag; no footer, no bar.
  const bare = renderQuoteCardHtml({ design: "quote-card" as any, headline: "x", imageUrl: "/x.jpg", style: { footerType: "none" } });
  expect(bare).not.toContain('class="source"');
  expect(bare).not.toContain('class="bar"');
});

test("gaya bawaan: teks hitam Space Grotesk di kotak kuning, latar hitam, logo ganda di tengah atas", () => {
  const style = resolveEditorialStyles({}, "quote-card");
  expect(style.headline).toMatchObject({ color: "#000000", fontFamily: "space-grotesk", fontWeight: 700 });
  expect((style.headline as any).backgroundColor).toBe("#F2FF3A");
  expect(style.backgroundColor).toBe("#000000");
  expect(style).toMatchObject({ logoPlacement: "top", logoPosition: "center", logoVariant: "dual", footerType: "official-socials" });
  // Other designs keep their defaults.
  expect(resolveEditorialStyles({}, "single-image")).toMatchObject({ backgroundColor: "#13151B", logoPlacement: "inline", logoPosition: "left" });
});

test("Space Grotesk: pilihan font editorial, tertanam hanya di dokumen yang memakainya", () => {
  expect(EDITORIAL_FONT_OPTIONS.some((font) => font.id === "space-grotesk")).toBe(true);
  // Other documents stay byte for byte as before.
  expect(editorialFontCss()).not.toContain("Space Grotesk");
  const quote = renderQuoteCardHtml({ design: "quote-card" as any, headline: "x", style: {} });
  expect(quote).toContain("@font-face{font-family:'Space Grotesk'");
  expect(withSpaceGrotesk(quote)).toBe(quote);
  const other = renderImageSlideHtml({ design: "single-image", slideType: "cover", content: { title: "x" }, images: {}, style: { headline: { fontFamily: "space-grotesk" } } } as any);
  expect(other).toContain("@font-face{font-family:'Space Grotesk'");
  expect(renderImageSlideHtml({ design: "single-image", slideType: "cover", content: { title: "x" }, images: {}, style: {} } as any)).not.toContain("Space Grotesk");
});

test("brand kit: kotak ikut warna kategori brand, latar tetap gelap", () => {
  const styled = applyBrandKit("editorial", {}, { ...DEFAULT_BRAND_KIT, categoryBackground: "#22CCAA", background: "#FFFFFF" }, { design: "quote-card" }) as any;
  expect(styled.headline.backgroundColor).toBe("#22CCAA");
  expect(styled.backgroundColor).toBe("#000000");
});

test("lewat renderImageSlideHtml: judul slide jadi kutipan", () => {
  const html = renderImageSlideHtml({ design: "quote-card", slideType: "cover", content: { title: "Kami datang untuk juara", source: "Via Interview" }, images: { primary: "/x.jpg" }, style: {} } as any);
  expect(html).toContain("Kami datang untuk juara");
  expect(html).toContain('data-design="quote-card"');
});
