import { beforeEach, describe, expect, test } from "bun:test";
import { LAYERS_TEMPLATE_ID, makeLayer, normalizeLayerDoc, type LayerDoc } from "../packages/template-engine/src";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";

/** Ctrl+Z on a builder design: a content's own copy comes back as it was, also after the switch away from it is taken back. */
const design = (x: number): LayerDoc => { const parsed = normalizeLayerDoc({ version: 1, format: "4:5", background: "#101014", layers: [makeLayer("text", { bind: "title", x, y: 300, w: 800, h: 200, size: 80 }, "t")] }); if ("error" in parsed) throw new Error(parsed.error); return parsed.doc; };
const TEMPLATE = design(100), OWN = design(260);
const layers = (layerDoc: LayerDoc, change: object = {}) => ({ imageMode: "single", layerTemplateId: "lt", layerTemplateName: "Desain uji", layerDoc, aspectRatio: "4:5", width: 1080, height: 1350, ...change });
let output: any;
const { writes, schema } = useFakeDb((table) => table === schema.contentOutputs ? [{ ...output, output }] : table === schema.layerTemplates ? [{ id: "lt", workspaceId: "ws_mokultur", name: "Desain uji", doc: TEMPLATE, updatedAt: new Date() }] : table === schema.contents ? [{ id: "c", workspaceId: "ws_mokultur", title: "Uji" }] : []);
beforeEach(() => { writes.length = 0; });

const { PATCH } = await import("../apps/web/src/routes/api/outputs/[id]/+server");
async function save(templateId: string, config: object, body: object) {
  output = { id: "out", contentId: "c", type: "carousel", status: "ready", templateId, config };
  const response = await PATCH({ params: { id: "out" }, locals: workspaceLocals(), request: new Request("http://localhost/api/outputs/out", { method: "PATCH", body: JSON.stringify(body) }) } as any);
  const stored = writes.find((write) => write.kind === "update" && write.table === schema.contentOutputs)?.data as any;
  return { status: response.status, config: stored?.config, x: stored?.config?.layerDoc?.layers?.[0]?.x };
}

describe("PATCH /api/outputs/:id with a builder design", () => {
  test("a switch to the design takes the template's document, whatever copy is sent along", async () => {
    const saved = await save("tmpl_classic_white_images", { imageMode: "single" }, { templateId: LAYERS_TEMPLATE_ID, config: { ...layers(OWN), editLayerDoc: true } });
    expect([saved.status, saved.x, saved.config.layerDocEdited]).toEqual([200, 100, undefined]);
  });
  test("a switch away that is taken back brings the content's own copy with it", async () => {
    const saved = await save("tmpl_classic_white_images", { imageMode: "single" }, { templateId: LAYERS_TEMPLATE_ID, config: layers(OWN, { layerDocEdited: true, restoreLayerDoc: true }) });
    expect([saved.status, saved.x, saved.config.layerDocEdited, "restoreLayerDoc" in saved.config]).toEqual([200, 260, true, false]);
  });
  test("a change to the copy that is taken back leaves the design as its template's again", async () => {
    const saved = await save(LAYERS_TEMPLATE_ID, layers(OWN, { layerDocEdited: true }), { config: layers(TEMPLATE, { restoreLayerDoc: true }) });
    expect([saved.status, saved.x, saved.config.layerDocEdited]).toEqual([200, 100, false]);
  });
  test("\"Pakai versi terbaru\" is the template's document, also right after a Ctrl+Z", async () => {
    const saved = await save(LAYERS_TEMPLATE_ID, layers(OWN, { layerDocEdited: true }), { templateId: LAYERS_TEMPLATE_ID, config: layers(OWN, { restoreLayerDoc: true, refreshLayerDoc: true }) });
    expect([saved.status, saved.x, saved.config.layerDocEdited, "refreshLayerDoc" in saved.config]).toEqual([200, 100, undefined, false]);
  });
  test("a copy that is not a document is refused", async () => {
    const saved = await save("tmpl_classic_white_images", { imageMode: "single" }, { templateId: LAYERS_TEMPLATE_ID, config: { ...layers(OWN), layerDoc: { layers: "x" }, restoreLayerDoc: true } });
    expect([saved.status, saved.config]).toEqual([400, undefined]);
  });
  test("a design without a copy never stores the word", async () => {
    const saved = await save("tmpl_classic_white_images", { imageMode: "single" }, { config: { imageMode: "single", restoreLayerDoc: true } });
    expect("restoreLayerDoc" in saved.config).toBe(false);
  });
});
