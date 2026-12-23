import { beforeEach, describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";
import { workspaceLocals } from "./helpers/workspace-locals";

/**
 * A carousel's pages on the server: a page added or put back is one request (its text, its look and
 * its place), a copy stands next to its original, and whatever changes the pages asks for a new render.
 */
const LOOK = { headline: { fontSize: 84, autoFit: false }, backgroundColor: "#F2EDE3" };
const slides = [1, 2, 3].map((position) => ({ id: `s${position}`, outputId: "out", position, templateSlideType: "textImage", content: { heading: `Halaman ${position}` }, styleOverrides: position === 2 ? LOOK : {} }));
let output: any;
const pages = (...ids: string[]) => structuredClone(slides).filter((row) => !ids.length || ids.includes(row.id)).map((row) => ({ ...row, slide: row }));
/** What the next reads of the pages answer, in turn (the pretend database does not read conditions); after these, every page. */
let reads: ReturnType<typeof pages>[] = [];
const { writes, schema } = useFakeDb((table) => table === schema.contentOutputs ? [{ ...output, output }] : table === schema.carouselSlides ? reads.shift() ?? pages() : table === schema.contents ? [{ id: "c", workspaceId: "ws_mokultur" }] : []);
beforeEach(() => { writes.length = 0; reads = []; output = { id: "out", contentId: "c", workspaceId: "ws_mokultur", templateId: "tmpl_classic_white_images", config: { imageMode: "carousel" } }; });

const { POST } = await import("../apps/web/src/routes/api/outputs/[id]/slides/+server");
const add = (body: object) => (async () => POST({ params: { id: "out" }, locals: workspaceLocals(), request: new Request("http://localhost/api/outputs/out/slides", { method: "POST", body: JSON.stringify(body) }) } as any))()
  .then(async (response: Response) => ({ status: response.status, body: await response.json() }), (cause: any) => ({ status: cause?.status ?? 500, body: cause?.body ?? { message: String(cause) } }));
const { POST: COPY } = await import("../apps/web/src/routes/api/slides/[id]/duplicate/+server");
const { DELETE } = await import("../apps/web/src/routes/api/slides/[id]/+server");
const copy = (id: string, body?: object) => { reads = [pages(id), pages(id)]; return COPY({ params: { id }, locals: workspaceLocals(), request: new Request(`http://localhost/api/slides/${id}/duplicate`, { method: "POST", ...(body ? { body: JSON.stringify(body) } : {}) }) } as any) as Promise<Response>; };
/** The places given to pages that were there already, in the order they were written. */
const moved = () => writes.filter((write) => write.kind === "update" && write.table === schema.carouselSlides).map((write) => (write.data as any).position);
const asksForRender = () => writes.some((write) => write.kind === "update" && write.table === schema.contentOutputs && (write.data as any).status === "ready");
const inserted = () => writes.find((write) => write.kind === "insert" && write.table === schema.carouselSlides)?.data as any;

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

describe("POST /api/slides/:id/duplicate", () => {
  test("the copy stands right after its original, with its text and look; the pages after it move up", async () => {
    expect((await copy("s2")).status).toBe(201);
    expect(inserted()).toMatchObject({ position: 3, templateSlideType: "textImage", content: { heading: "Halaman 2" }, styleOverrides: LOOK });
    expect(moved()).toEqual([4]);
  });
  test("a copy of the last page is the last page", async () => {
    await copy("s3");
    expect(inserted().position).toBe(4);
    expect(moved()).toEqual([]);
  });
  test("several pages copied together: each names the page it goes after", async () => {
    await copy("s1", { insertAfterSlideId: "s2" });
    expect(inserted()).toMatchObject({ position: 3, content: { heading: "Halaman 1" } });
  });
  test("a page that is not in this carousel is no place to put it, and nothing is written", async () => {
    await expect(copy("s1", { insertAfterSlideId: "lain" })).rejects.toThrow("tidak ditemukan");
    expect(writes).toEqual([]);
  });
});

describe("a rendered carousel whose pages change", () => {
  test("asks for a new render when a page is added, copied or removed: its files would still show the old pages", async () => {
    await add({ templateSlideType: "textImage", content: {} });
    expect(asksForRender()).toBe(true);
    writes.length = 0;
    await copy("s2");
    expect(asksForRender()).toBe(true);
    writes.length = 0;
    reads = [pages("s2"), pages("s2"), pages(), pages("s2"), pages("s1", "s3")];
    expect((await DELETE({ params: { id: "s2" }, locals: workspaceLocals() } as any)).status).toBe(200);
    expect([asksForRender(), moved()]).toEqual([true, [1, 2]]);
  });
});
