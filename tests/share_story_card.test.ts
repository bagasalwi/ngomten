import { describe, expect, test } from "bun:test";
import { renderShareStoryHtml, shareStoryHint } from "../packages/template-engine/src/share-story";

describe("the \"Post baru\" Story card's bottom line", () => {
  test("with Instagram's post sticker (session accounts) it says to tap", () => {
    expect(shareStoryHint({ tappable: true, username: "mokultur" })).toBe("Ketuk untuk lihat post");
  });

  test("without a sticker (Meta token: the API has none) it points to the profile instead", () => {
    expect(shareStoryHint({ tappable: false, username: "mokultur" })).toBe("Lihat post lengkapnya di profil @mokultur");
    expect(shareStoryHint({ tappable: false, username: "@mokultur" })).toBe("Lihat post lengkapnya di profil @mokultur");
    expect(shareStoryHint({ tappable: false, username: null })).toBe("Lihat post lengkapnya di profil");
  });

  test("the card draws the line it is given, and the tap line only when none is given", () => {
    const html = renderShareStoryHtml({ imageUrl: "x.jpg", aspect: 0.8, hint: "Lihat post lengkapnya di profil @mokultur" });
    expect(html).toContain(">Lihat post lengkapnya di profil @mokultur<");
    expect(html).not.toContain("Ketuk untuk lihat post");
    expect(renderShareStoryHtml({ imageUrl: "x.jpg", aspect: 0.8 })).toContain(">Ketuk untuk lihat post<");
  });
});
