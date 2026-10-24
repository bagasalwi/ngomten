import { describe, expect, test } from "bun:test";
import { EASY_IMAGE_TEMPLATES, EMPTY_BRAND, applyBrandKit, DEFAULT_BRAND_KIT, formatTweetText, getBuiltInTemplateDefaults, imageDesignForTemplate, renderImageSlideHtml, safeTweetAvatar, templateRegistry, validateEditorialStyleOverrides } from "../packages/template-engine/src";
import { fetchTweetCard, formatTweetCount, formatTweetDate, parseTweetUrl, tweetBadge, TweetFetchError } from "../packages/source-adapters/src/tweet";
import { tweetSlideContent } from "../apps/worker/src/tweet-fill";

const AVATAR = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const slide = (content: Record<string, unknown>, style: Record<string, unknown> = {}, image?: string) =>
  renderImageSlideHtml({ design: "tweet-card", slideType: "cover", content, images: { primary: image }, style, brand: { ...EMPTY_BRAND, instagram: "mokultur" } } as any);

describe("Tweet template", () => {
  test("is a single-image design with one cover page", () => {
    expect(imageDesignForTemplate("tmpl_mokultur_tweet_card")).toBe("tweet-card");
    expect(Object.keys(templateRegistry.get("mokultur-tweet-card")?.slideTypes || {})).toEqual(["cover"]);
    expect(EASY_IMAGE_TEMPLATES.some((template) => template.id === "tmpl_mokultur_tweet_card")).toBe(true);
    expect(getBuiltInTemplateDefaults("mokultur-tweet-card")).toMatchObject({ width: 1080, height: 1350, aspectRatio: "4:5" });
  });

  test("draws the account as X does: name, badge, @handle, avatar, text, time, views and counts", () => {
    const html = slide({ title: "Halo @mokultur **penting** #anime https://example.com/sangat/panjang/sekali/alamatnya <b>", tweetName: "NASA", tweetHandle: "@NASA", tweetVerified: "grey", tweetAvatar: AVATAR,
      tweetDate: "22.34 · 23 Okt 2026", tweetViews: "493 rb", tweetReplies: "179", tweetReposts: "825", tweetLikes: "4,8 rb" }, {}, "/photo.jpg");
    expect(html).toContain('data-design="tweet-card"');
    expect(html).toContain(">NASA</span>");
    expect(html).toContain("@NASA</div>");
    expect(html).toContain('fill="#829AAB"');
    expect(html).toContain(`src="${AVATAR}"`);
    expect(html).toContain("22.34 · 23 Okt 2026 · <b>493 rb</b> Tayangan");
    expect(html).toContain("4,8 rb");
    expect(html).toContain('<span class="link">@mokultur</span>');
    expect(html).toContain('<span class="link">#anime</span>');
    expect(html).toContain("<strong>penting</strong>");
    expect(html).toContain("&lt;b&gt;");
    expect(html).toContain('src="/photo.jpg"');
    // Without a photo there is no photo box; without the counts row there is no row.
    expect(slide({ title: "x" })).not.toContain('class="media"');
    expect(slide({ title: "x" }, { tweetStats: false })).not.toContain('class="stats"');
  });

  test("themes, the business avatar shape and no outside avatar addresses", () => {
    expect(slide({ title: "x" }, { tweetTheme: "dark" })).toContain("background:#000000;color:#E7E9EA");
    expect(slide({ title: "x" }, { tweetTheme: "dim" })).toContain("background:#15202B");
    expect(slide({ title: "x", tweetVerified: "gold", tweetAvatar: AVATAR })).toContain("border-radius:18%");
    // A social footer image turns white on a dark page and stays as it is on a light one.
    expect(slide({ title: "x" }, { footerType: "official-socials" })).toContain(".foot img{filter:brightness(0) invert(1)}");
    expect(slide({ title: "x" }, { footerType: "official-socials", backgroundColor: "#F1FF32" })).not.toContain(".foot img{filter");
    expect(safeTweetAvatar("https://pbs.twimg.com/a.jpg")).toBe("");
    expect(safeTweetAvatar(AVATAR)).toBe(AVATAR);
    expect(slide({ title: "x", tweetName: "Budi", tweetAvatar: "javascript:alert(1)" })).toContain('class="avatar initial"');
    expect(validateEditorialStyleOverrides({ tweetTheme: "neon" })).toBe("tweetTheme must be light, dim, or dark");
    expect(validateEditorialStyleOverrides({ tweetTheme: "dim", tweetStats: false })).toBeNull();
  });

  test("links are shortened like X", () => {
    expect(formatTweetText("lihat https://www.example.com/a")).toBe('lihat <span class="link">example.com/a</span>');
  });

  test("the brand kit gives the page its category colour and leaves the card's text alone", () => {
    const styled = applyBrandKit("editorial", { headline: { fontFamily: "inter" } }, { ...DEFAULT_BRAND_KIT, categoryBackground: "#22CCAA", headlineFont: "lilita-one" }, { design: "tweet-card" }) as any;
    expect(styled.backgroundColor).toBe("#22CCAA");
    expect(styled.headline.fontFamily).toBe("inter");
  });
});

describe("tweet from an X link", () => {
  const fixture = {
    code: 200,
    tweet: {
      id: "2113655288687431819", text: "Ahh &amp; blue lagoon", created_timestamp: 1792794956, replies: 179, retweets: 825, likes: 4812, views: 493110,
      author: { name: "NASA", screen_name: "NASA", avatar_url: "https://pbs.twimg.com/profile_images/1/a_normal.jpg", verification: { verified: true, type: "government" } },
      media: { photos: [{ url: "https://pbs.twimg.com/media/HVU2.jpg" }] },
    },
  };
  const fetcher = (async (url: string) => {
    if (String(url).startsWith("https://api.fxtwitter.com/NASA/status/2113655288687431819")) return new Response(JSON.stringify(fixture), { status: 200, headers: { "content-type": "application/json" } });
    if (String(url).includes("profile_images/1/a_200x200.jpg")) return new Response(new Uint8Array([255, 216, 255, 224]), { status: 200, headers: { "content-type": "image/jpeg" } });
    if (String(url).includes("/status/40404")) return new Response(JSON.stringify({ code: 404 }), { status: 404 });
    return new Response("no", { status: 500 });
  }) as typeof fetch;

  test("maps the author, badge, avatar, text, time, counts and full-size photo", async () => {
    const card = await fetchTweetCard("https://twitter.com/NASA/status/2113655288687431819?s=20", fetcher);
    expect(card.fields).toMatchObject({ title: "Ahh & blue lagoon", tweetName: "NASA", tweetHandle: "NASA", tweetVerified: "grey", tweetDate: "05.35 · 24 Okt 2026",
      tweetReplies: "179", tweetReposts: "825", tweetLikes: "4,8 rb", tweetViews: "493 rb", tweetUrl: "https://x.com/NASA/status/2113655288687431819" });
    expect(card.fields.tweetAvatar).toBe("data:image/jpeg;base64,/9j/4A==");
    expect(card.photos).toEqual(["https://pbs.twimg.com/media/HVU2.jpg?name=orig"]);
  });

  test("says what went wrong", async () => {
    await expect(fetchTweetCard("https://example.com/x", fetcher)).rejects.toBeInstanceOf(TweetFetchError);
    await expect(fetchTweetCard("https://x.com/NASA/status/40404", fetcher)).rejects.toThrow("Tweet tidak ditemukan");
    await expect(fetchTweetCard("https://x.com/NASA/status/55555", fetcher)).rejects.toThrow("X sedang tidak bisa dibaca");
  });

  test("counts, dates, badges and links", () => {
    expect([999, 1200, 86232, 120500, 1_500_000, null].map(formatTweetCount)).toEqual(["999", "1,2 rb", "86,2 rb", "120 rb", "1,5 jt", ""]);
    expect(formatTweetDate(1792794956)).toBe("05.35 · 24 Okt 2026");
    expect([{ verified: true, type: "business" }, { verified: true, type: null }, { verified: false }].map(tweetBadge)).toEqual(["gold", "blue", ""]);
    expect(parseTweetUrl("https://mobile.twitter.com/a_b/status/12345?x=1")).toEqual({ handle: "a_b", id: "12345" });
    expect(parseTweetUrl("https://x.com/a/likes")).toBeNull();
  });

  test("a page made from the link takes the tweet and its first photo, keeping a photo already chosen", () => {
    const card = { id: "1", photos: [], fields: { title: "t", tweetName: "n", tweetHandle: "h", tweetVerified: "" as const, tweetAvatar: "", tweetDate: "", tweetReplies: "", tweetReposts: "", tweetLikes: "", tweetViews: "", tweetUrl: "u" } };
    expect(tweetSlideContent({ title: "Judul", image: "" }, card, "ast_photo")).toMatchObject({ title: "t", tweetName: "n", image: "ast_photo" });
    expect(tweetSlideContent({ image: "ast_mine" }, card, "ast_photo").image).toBe("ast_mine");
  });
});

describe("Reels Card in the tweet style", () => {
  const { renderReelsCardHtml, validateReelsCard } = require("../packages/template-engine/src") as typeof import("../packages/template-engine/src");
  const tweet = { cardStyle: "tweet", headline: "Halo @ado #24", tweetName: "Ado", tweetHandle: "ado1024imokenp", tweetVerified: "blue", tweetAvatar: AVATAR, tweetDate: "22.01 · 23 Okt 2026", tweetViews: "1,7 jt", tweetReplies: "8,3 rb", tweetReposts: "22,9 rb", tweetLikes: "157 rb" };

  test("the card is the post from X, with the video's card place and no editorial parts", () => {
    const html = renderReelsCardHtml({ ...tweet, category: "Music", source: "Sumber: X", cardBottom: 600 });
    expect(html).toContain('data-card-style="tweet"');
    expect(html).toContain("bottom:600px");
    expect(html).toContain(">Ado</span>");
    expect(html).toContain("@ado1024imokenp");
    expect(html).toContain('fill="#1D9BF0"');
    expect(html).toContain(`src="${AVATAR}"`);
    expect(html).toContain('<span style="color:#1D9BF0">@ado</span>');
    expect(html).toContain("1,7 jt</b> Tayangan");
    expect(html).toContain("157 rb");
    expect(html).not.toContain("Sumber: X");
    expect(html).not.toContain(">Music<");
    expect(renderReelsCardHtml({ ...tweet, tweetStats: false })).not.toContain("22,9 rb");
    expect(renderReelsCardHtml({ ...tweet, tweetTheme: "dark" })).toContain("background:rgba(0,0,0,1)");
  });

  test("the editorial card is unchanged and bad tweet values are refused", () => {
    expect(renderReelsCardHtml({ headline: "Judul" })).not.toContain("data-card-style");
    expect(validateReelsCard({ ...tweet, tweetAvatar: "https://pbs.twimg.com/a.jpg" })).toBe("Foto profil tweet tidak valid. Ambil ulang tweet-nya.");
    expect(validateReelsCard({ ...tweet, cardStyle: "poster" })).toBe("Gaya kartu tidak valid.");
    expect(validateReelsCard({ ...tweet, tweetTheme: "neon" })).toBe("Tema tweet tidak valid.");
    expect(validateReelsCard(tweet)).toBeNull();
  });
});
