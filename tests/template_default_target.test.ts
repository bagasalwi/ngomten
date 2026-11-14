import { describe, expect, test } from "bun:test";
import { makeLayer, type LayerDoc } from "../packages/template-engine/src";
import { templateDefaultTarget } from "../apps/web/src/lib/template-default-target";

const doc = (y: number): LayerDoc => ({ version: 1, format: "9:16", background: "#000000", layers: [makeLayer("video", { x: 126, y, w: 828, h: 466 }, "v"), makeLayer("text", { bind: "title", x: 126, y: 1006, w: 828, h: 318 }, "t")] });
const templates = [{ id: "lt_kutipan", name: "Kaca · Kutipan (Reels)", doc: doc(410) }];

describe("where 'Jadikan default template' saves", () => {
  test("a design from the bank saves its settings as the template's default", () => {
    expect(templateDefaultTarget("tmpl_mokultur_white_reels", { layoutStyle: "mokultur-white", headlineSize: 60 }, templates))
      .toEqual({ kind: "template", id: "tmpl_mokultur_white_reels", config: { layoutStyle: "mokultur-white", headlineSize: 60 } });
  });
  test("a builder reel saves this content's own design as the builder template it came from", () => {
    const target = templateDefaultTarget("tmpl_layers_reel", { layoutStyle: "layers-reel", layerTemplateId: "lt_kutipan", layerDoc: doc(520), headline: "Judul konten ini" }, templates);
    expect(target).toMatchObject({ kind: "layer", id: "lt_kutipan", name: "Kaca · Kutipan (Reels)" });
    if (target.kind !== "layer") throw new Error("not a builder target");
    expect(target.doc.layers.find((l) => l.id === "v")!.y).toBe(520);
    // Only the design goes into the template, never this content's texts.
    expect(JSON.stringify(target)).not.toContain("Judul konten ini");
  });
  test("a builder post does the same", () => {
    expect(templateDefaultTarget("tmpl_layers", { layerTemplateId: "lt_kutipan", layerDoc: doc(300) }, templates)).toMatchObject({ kind: "layer", id: "lt_kutipan" });
  });
  test("a builder design whose template was deleted, or whose copy is broken, says so instead of failing oddly", () => {
    expect(templateDefaultTarget("tmpl_layers_reel", { layoutStyle: "layers-reel", layerTemplateId: "lt_gone", layerDoc: doc(410) }, templates))
      .toEqual({ kind: "error", error: "Template desain ini sudah dihapus, jadi tidak ada yang bisa dijadikan default." });
    expect(templateDefaultTarget("tmpl_layers_reel", { layoutStyle: "layers-reel", layerTemplateId: "lt_kutipan", layerDoc: { layers: "x" } }, templates).kind).toBe("error");
  });
});
