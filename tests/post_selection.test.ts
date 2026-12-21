import { describe, expect, test } from "bun:test";

// Final review: Buat post swallowed why a picked output could not be used (render files cleaned
// up), so clicking its card did nothing. The Konten step now says why.
const { pickedOutput } = await import("../apps/web/src/lib/server/post-selection");
const { PostInputError } = await import("../apps/web/src/lib/server/social-posts");

describe("pickedOutput", () => {
  const selection = { outputId: "out_1", contentId: "cnt_1", name: "Reels", kind: "video", stale: false, caption: "", files: [] } as any;
  test("no ?output= picks nothing and says nothing", async () => {
    expect(await pickedOutput(null, "ws_1", async () => selection)).toEqual({ selected: null, selectedError: null });
  });
  test("a usable output is selected", async () => {
    expect(await pickedOutput("out_1", "ws_1", async () => selection)).toEqual({ selected: selection, selectedError: null });
  });
  test("missing render files say why", async () => {
    const result = await pickedOutput("out_1", "ws_1", async () => { throw new PostInputError("File hasil render tidak ditemukan. Render ulang kontennya."); });
    expect(result).toEqual({ selected: null, selectedError: "File hasil render tidak ditemukan. Render ulang kontennya." });
  });
  test("an output without a render, or any other failure, still says something", async () => {
    expect((await pickedOutput("out_1", "ws_1", async () => null)).selectedError).toBe("Hasil render ini tidak ditemukan. Render ulang kontennya, atau pilih yang lain.");
    expect((await pickedOutput("out_1", "ws_1", async () => { throw new Error("db down"); })).selectedError).toBe("Hasil render ini belum bisa dibuka. Coba lagi, atau pilih yang lain.");
  });
});
