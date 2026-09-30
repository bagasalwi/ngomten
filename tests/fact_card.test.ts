import { expect, test } from "bun:test";
import { imageDesignForTemplate, parseFactRows, renderMokulturFactCardHtml, templateRegistry } from "../packages/template-engine/src/index";

test("parseFactRows membaca Label: Isi, membuang baris kosong, maksimal 4", () => {
  const rows = parseFactRows("Judul: Edge of Tomorrow\nStudio: \nSutradara: Doug Liman\nTayang: 2014\nDurasi: 113 menit\nBonus: x");
  expect(rows).toEqual([
    { label: "Judul", value: "Edge of Tomorrow" },
    { label: "Sutradara", value: "Doug Liman" },
    { label: "Tayang", value: "2014" },
    { label: "Durasi", value: "113 menit" },
  ]);
});

test("template terdaftar sebagai desain gambar fact-card", () => {
  expect(imageDesignForTemplate("tmpl_mokultur_fact_card_images")).toBe("fact-card");
  expect(templateRegistry.get("mokultur-fact-card-images")?.slideTypes?.cover).toBeDefined();
});

test("render memuat headline, fakta, dan meng-escape input", () => {
  const html = renderMokulturFactCardHtml({
    highlight: "Film", headline: "**Edge** of Tomorrow", facts: "Studio: <b>WB</b>", imageUrl: "/x.jpg",
  });
  expect(html).toContain("<strong>Edge</strong>");
  expect(html).toContain("<dt>Studio</dt>");
  expect(html).toContain("&lt;b&gt;WB&lt;/b&gt;");
  expect(html).not.toContain("<b>WB</b>");
});
