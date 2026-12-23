import { beforeEach, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";

/** A page added or put back is one request: its text, its look and its place, all of it or nothing. */
const slides = [1, 2, 3].map((position) => ({ id: `s${position}`, outputId: "out", position, templateSlideType: "textImage", content: {}, styleOverrides: {} }));
let output: any;
const { writes, schema } = useFakeDb((table) => table === schema.contentOutputs ? [{ ...output, output }] : table === schema.carouselSlides ? structuredClone(slides) : table === schema.contents ? [{ id: "c", workspaceId: "ws_mokultur" }] : []);
beforeEach(() => { writes.length = 0; output = { id: "out", contentId: "c", workspaceId: "ws_mokultur", templateId: "tmpl_classic_white_images", config: { imageMode: "carousel" } }; });

const { POST } = await import("../apps/web/src/routes/api/outputs/[id]/slides/+server");
const add = (body: object) => (async () => POST({ params: { id: "out" }, locals: workspaceLocals(), request: new Request("http://localhost/api/outputs/out/slides", { method: "POST", body: JSON.stringify(body) }) } as any))()
  .then(async (response: Response) => ({ status: response.status, body: await response.json() }), (cause: any) => ({ status: cause?.status ?? 500, body: cause?.body ?? { message: String(cause) } }));
const inserted = () => writes.find((write) => write.kind === "insert" && write.table === schema.carouselSlides)?.data as any;
const LOOK = { headline: { fontSize: 84, autoFit: false }, backgroundColor: "#F2EDE3" };

describe("POST /api/outputs/:id/slides", () => {
  test("a new page gets the template's own texts, goes after the page named, or last", async () => {
    expect((await add({ templateSlideType: "textImage", content: { heading: "Baru" }, insertAfterSlideId: "s1" })).status).toBe(201);
    expect(inserted()).toMatchObject({ position: 2, content: { heading: "Baru", badge: "BERITA" }, styleOverrides: {} });
    writes.length = 0;
    await add({ templateSlideType: "textImage", content: {} });
    expect(inserted().position).toBe(4);
  });
  test("a new page takes its look along", async () => {
    await add({ templateSlideType: "textImage", content: {}, styleOverrides: LOOK, insertAfterSlideId: "s3" });
    expect(inserted()).toMatchObject({ position: 4, styleOverrides: LOOK });
  });
  test("a page put back is exactly what it was: no texts of the template it never had, its look, its place", async () => {
    expect((await add({ templateSlideType: "textImage", content: { heading: "Dua" }, styleOverrides: LOOK, insertAfterSlideId: "s1", restore: true })).status).toBe(201);
    expect(inserted()).toMatchObject({ position: 2, content: { heading: "Dua" }, styleOverrides: LOOK });
    expect(inserted().content).toEqual({ heading: "Dua" });
  });
  test("put back with no page before it, it is the first", async () => {
    await add({ templateSlideType: "cover", content: { title: "Satu" }, restore: true });
    expect(inserted().position).toBe(1);
    // The pages after it moved up one place, the last one first.
    expect(writes.filter((write) => write.kind === "update" && write.table === schema.carouselSlides).map((write) => (write.data as any).position)).toEqual([4, 3, 2]);
  });
  test("a look the editor could not have made is refused before anything is written", async () => {
    const refused = await add({ templateSlideType: "textImage", content: {}, styleOverrides: { backgroundColor: "url(https://x.test/a.png)" }, restore: true });
    expect(refused.status).toBe(400);
    expect(writes).toEqual([]);
  });
});
