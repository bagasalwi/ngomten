import { describe, expect, test } from "bun:test";
import { useFakeDb } from "./helpers/fake-db";

let linkBio: unknown = null;
const published = (postId: string, platform: string, at: string, options: Record<string, unknown> = {}) => ({
  postId, platform, url: `https://example.invalid/${platform}/${postId}`, publishedAt: new Date(at), options, caption: `Judul ${postId}\nisi`, media: { kind: "photo" },
});
const fake = useFakeDb((table) => {
  if (table === fake.schema.workspaces) return [{ id: "ws_bio", name: "Ngobrolin", slug: "ngobrolin", linkBio, brand: { name: "Ngobrolin Kultur", instagram: "@ngobrolinkultur" } }];
  if (table === fake.schema.publications) return [
    published("sp_story", "instagram", "2026-10-24T10:00:00Z", { kind: "story", storyOf: "sp_new" }),
    published("sp_new", "instagram", "2026-10-24T09:00:00Z", { kind: "photo" }),
    published("sp_new", "tiktok", "2026-10-24T08:59:00Z"),
    published("sp_old", "instagram", "2026-10-20T09:00:00Z", { kind: "carousel" }),
  ];
  return [];
});

const { normalizeLinkBio, validateLinkBio, publicLinkBio, bioThumbnail } = await import("../apps/web/src/lib/server/link-bio");

describe("link in bio settings", () => {
  test("off by default, latest posts on, only http(s) links with a label", () => {
    expect(normalizeLinkBio(null)).toEqual({ enabled: false, description: "", links: [], showPosts: true });
    const bio = normalizeLinkBio(JSON.stringify({ enabled: true, links: [
      { label: " Podcast ", url: " https://example.invalid/podcast " },
      { label: "Jahat", url: "javascript:alert(1)" },
      { label: "", url: "https://example.invalid/tanpa-judul" },
    ] }));
    expect(bio.enabled).toBe(true);
    expect(bio.links).toEqual([{ label: "Podcast", url: "https://example.invalid/podcast" }]);
    expect(normalizeLinkBio({ links: Array.from({ length: 20 }, (_, i) => ({ label: `L${i}`, url: `https://example.invalid/${i}` })) }).links).toHaveLength(12);
  });

  test("saving says which link is wrong; empty rows are skipped", () => {
    expect(validateLinkBio({ links: [{ label: "Toko", url: "toko.example" }] })).toEqual({ error: 'Alamat tautan "Toko" harus diawali https://.' });
    expect(validateLinkBio({ links: [{ label: "", url: "https://example.invalid" }] })).toEqual({ error: "Setiap tautan perlu judul." });
    expect(validateLinkBio({ links: [{ label: "", url: "" }, { label: "Toko", url: "https://example.invalid/toko" }] })).toMatchObject({ links: [{ label: "Toko", url: "https://example.invalid/toko" }] });
  });
});

describe("public link in bio page", () => {
  test("a workspace that has not switched it on has no page", async () => {
    linkBio = { enabled: false };
    expect(await publicLinkBio("ngobrolin")).toBeNull();
  });

  test("latest feed posts once each, with every platform they went to, stories left out", async () => {
    linkBio = { enabled: true, description: "Ngobrolin film.", links: [{ label: "Podcast", url: "https://example.invalid/podcast" }] };
    const page = await publicLinkBio("ngobrolin");
    expect(page?.workspace).toEqual({ name: "Ngobrolin", slug: "ngobrolin" });
    expect(page?.bio.links).toHaveLength(1);
    expect(page?.posts.map((post) => post.id)).toEqual(["sp_new", "sp_old"]);
    expect(page?.posts[0].links.map((link) => link.platform)).toEqual(["instagram", "tiktok"]);
    expect(page?.posts[0].text).toBe("Judul sp_new");
  });

  test("no posts when the admin hides them; no picture for a post the page does not show", async () => {
    linkBio = { enabled: true, showPosts: false };
    expect((await publicLinkBio("ngobrolin"))?.posts).toEqual([]);
    linkBio = { enabled: true };
    expect(await bioThumbnail("ngobrolin", "sp_story")).toBeNull();
    expect(fake.writes).toEqual([]);
  });
});
