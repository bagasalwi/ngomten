import { describe, expect, it } from "bun:test";
import { facebookPagesOf, readFacebookPages } from "../apps/web/src/lib/server/social-accounts";
import { PostInputError, readMusic } from "../apps/web/src/lib/server/social-posts";

describe("Publikasi: saved Facebook Pages", () => {
  it("keeps named pages with numeric ids, once each", () => {
    const read = readFacebookPages([{ id: " 1234567890 ", name: "  Ngobrolin   Kultur ", type: "PAGE" }, { id: "1234567890", name: "Dup" }, { id: "99999", name: "Bagas", type: "USER" }]);
    expect(read).toEqual({ pages: [{ id: "1234567890", name: "Ngobrolin Kultur", type: "PAGE" }, { id: "99999", name: "Bagas", type: "USER" }] });
    expect(readFacebookPages([{ id: "abc", name: "x" }])).toEqual({ error: "ID Page Facebook harus berupa angka (5–30 digit)." });
    expect(readFacebookPages([{ id: "123456", name: " " }])).toEqual({ error: "Beri nama untuk setiap Page." });
    expect("error" in readFacebookPages(Array.from({ length: 11 }, (_, i) => ({ id: `1234${i}0`, name: `P${i}` })))).toBe(true);
  });

  it("reads what the account stored, ignoring broken entries", () => {
    expect(facebookPagesOf({ facebookPages: [{ id: "123456", name: "A" }, { id: "x" }], facebookLast: "123456" })).toEqual({ pages: [{ id: "123456", name: "A", type: "PAGE" }], last: "123456" });
    expect(facebookPagesOf(null)).toEqual({ pages: [], last: "" });
  });
});

describe("Publikasi: Instagram music on a photo or carousel", () => {
  it("keeps Instagram's ids, the names and the start", () => {
    expect(readMusic({ audioAssetId: 777, audioClusterId: "888", title: " Lagu  ", artist: "Band", musicCanonicalId: "123", durationMs: 120000.4, startMs: -5, coverUrl: "https://x" }))
      .toEqual({ audioAssetId: "777", audioClusterId: "888", title: "Lagu", artist: "Band", musicCanonicalId: "123", durationMs: 120000, startMs: 0 });
    expect(readMusic(null)).toBeNull();
    expect(() => readMusic({ audioAssetId: "77a", audioClusterId: "1" })).toThrow(PostInputError);
  });
});
