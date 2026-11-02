import { describe, expect, it } from "bun:test";
import {
  assertPublicUrl,
  extractYoutubeChannelId,
  fetchMonitorItems,
  itemToContentRequest,
  matchesMonitorKeywords,
  MonitorInputError,
  normalizeIntervalMinutes,
  normalizeMonitorKeywords,
  normalizeMonitorOptions,
  normalizeMonitorTarget,
  parseFeed,
  parseFxProfileStatuses,
  parseYtDlpFlatPlaylist,
  planMonitorRun,
  ytDlpSupportsTiktokProfiles,
  youtubeFeedUrl,
  type FeedItem,
} from "../packages/source-adapters/src/monitors";
import {
  ContentInputError,
  ContentEngine,
  ensureSourceMonitorPoll,
  isMonitorDue,
  nextPollAt,
  planPollJobs,
  selectDueMonitors,
  type SourceMonitor,
  type SourceMonitorItemRow,
  type SourceMonitorStore,
} from "../packages/content-engine/src";
import { runSourceMonitorPoll, type SourceMonitorPollDeps } from "../apps/worker/src/source-monitor";

// Trimmed copies of real responses (YouTube channel feed, BBC RSS 2.0, The Verge Atom, FxTwitter, yt-dlp).
const YOUTUBE_FEED = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <link rel="self" href="http://www.youtube.com/feeds/videos.xml?channel_id=UCGIY_O-8vW4rfX98KlMkvRg"/>
 <id>yt:channel:GIY_O-8vW4rfX98KlMkvRg</id>
 <title>Nintendo of America</title>
 <author><name>Nintendo of America</name><uri>https://www.youtube.com/channel/UCGIY_O-8vW4rfX98KlMkvRg</uri></author>
 <entry>
  <id>yt:video:98RiQHtCAB8</id>
  <yt:videoId>98RiQHtCAB8</yt:videoId>
  <title>Forever Ago – Launch Trailer – Nintendo Switch 2</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=98RiQHtCAB8"/>
  <published>2026-10-09T20:15:28+00:00</published>
  <updated>2026-10-11T11:54:44+00:00</updated>
  <media:group>
   <media:title>Forever Ago – Launch Trailer – Nintendo Switch 2</media:title>
   <media:description>Play Forever Ago now &amp; travel north.</media:description>
  </media:group>
 </entry>
 <entry>
  <id>yt:video:pTv3zD1o56I</id>
  <yt:videoId>pTv3zD1o56I</yt:videoId>
  <title>Return to the pixel-art world of FINAL FANTASY!</title>
  <link rel="alternate" href="https://www.youtube.com/shorts/pTv3zD1o56I"/>
  <published>2026-10-08T15:00:00+00:00</published>
 </entry>
</feed>`;

const RSS_FEED = `<?xml version="1.0" encoding="UTF-8"?><rss xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:atom="http://www.w3.org/2005/Atom" version="2.0">
  <channel>
    <title><![CDATA[BBC News]]></title>
    <link>https://www.bbc.co.uk/news/world</link>
    <item>
      <title><![CDATA[Saudi capital airport hit by <second> strike]]></title>
      <description><![CDATA[<p>The group says it carried out <b>attacks</b> over the weekend.</p>]]></description>
      <link>https://www.bbc.co.uk/news/articles/cr93znyk44e1o?at_medium=RSS&amp;at_campaign=rss</link>
      <guid isPermaLink="false">https://www.bbc.co.uk/news/articles/cr93znyk44e1o#0</guid>
      <pubDate>Sun, 11 Oct 2026 19:02:11 GMT</pubDate>
    </item>
    <item>
      <title>Trailer &#8211; &quot;Big&quot; reveal</title>
      <description>Watch it here</description>
      <link>https://youtu.be/dQw4w9WgXcQ</link>
      <pubDate>Sun, 11 Oct 2026 18:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>`;

const ATOM_FEED = `<?xml version="1.0" encoding="UTF-8"?><feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en-US">
  <title type="text">The Verge</title>
  <link rel="alternate" type="text/html" href="https://www.theverge.com" />
  <entry>
    <author><name>Terrence O'Brien</name></author>
    <title type="html"><![CDATA[Silicon Valley is falling in line]]></title>
    <link rel="replies" type="text/html" href="https://www.theverge.com/comments/1009406" />
    <link rel="alternate" type="text/html" href="https://www.theverge.com/ai/1009406/silicon-valley" />
    <id>https://www.theverge.com/?p=1009406</id>
    <updated>2026-10-11T14:33:56-04:00</updated>
    <published>2026-10-11T14:33:56-04:00</published>
    <summary type="html"><![CDATA[When the <em>announcement</em> came&#8230;]]></summary>
  </entry>
</feed>`;

const FX_STATUSES = {
  code: 200,
  results: [
    { id: "2108995985384894532", url: "https://x.com/NintendoAmerica/status/2108995985384894532", text: "No tricks, all treats!\nMore", created_timestamp: 1791658800, author: { screen_name: "NintendoAmerica" }, replying_to: null, reposted_by: null },
    { id: "2108995994184532147", text: "thread reply", created_timestamp: 1791658802, author: { screen_name: "NintendoAmerica" }, replying_to: { screen_name: "NintendoAmerica" } },
    { id: "2108633596412006616", text: "repost", created_timestamp: 1791572400, author: { screen_name: "NintendoStoreUS" }, reposted_by: { screen_name: "NintendoAmerica" } },
  ],
};

const YTDLP_TIKTOK = {
  _type: "playlist", id: "MS4wLjABAAAA", title: "tiktok",
  entries: [
    { id: "7694797676306615583", url: "https://www.tiktok.com/@tiktok/video/7694797676306615583", title: "this summer gave us pop songs", timestamp: 1791584711, ie_key: "TikTok" },
    { id: "bad", url: "https://www.tiktok.com/@tiktok/video/bad" },
  ],
};

describe("feed parsing", () => {
  it("reads YouTube channel feeds, including Shorts links", () => {
    const feed = parseFeed(YOUTUBE_FEED);
    expect(feed.title).toBe("Nintendo of America");
    expect(feed.author).toBe("Nintendo of America");
    expect(feed.items.map((item) => item.key)).toEqual(["yt:98RiQHtCAB8", "yt:pTv3zD1o56I"]);
    expect(feed.items[0]).toMatchObject({
      url: "https://www.youtube.com/watch?v=98RiQHtCAB8",
      title: "Forever Ago – Launch Trailer – Nintendo Switch 2",
      summary: "Play Forever Ago now & travel north.",
    });
    expect(feed.items[0].publishedAt?.toISOString()).toBe("2026-10-09T20:15:28.000Z");
    expect(feed.items[1].url).toBe("https://www.youtube.com/shorts/pTv3zD1o56I");
  });

  it("reads RSS 2.0 with CDATA, HTML descriptions and entities", () => {
    const feed = parseFeed(RSS_FEED);
    expect(feed.title).toBe("BBC News");
    expect(feed.items).toHaveLength(2);
    expect(feed.items[0]).toMatchObject({
      key: "https://www.bbc.co.uk/news/articles/cr93znyk44e1o#0",
      url: "https://www.bbc.co.uk/news/articles/cr93znyk44e1o?at_medium=RSS&at_campaign=rss",
      summary: "The group says it carried out attacks over the weekend.",
    });
    expect(feed.items[0].title).toContain("Saudi capital airport");
    expect(feed.items[0].publishedAt?.toISOString()).toBe("2026-10-11T19:02:11.000Z");
    expect(feed.items[1].title).toBe("Trailer – \"Big\" reveal");
  });

  it("reads Atom entries using the alternate link", () => {
    const [entry] = parseFeed(ATOM_FEED).items;
    expect(entry).toMatchObject({
      key: "https://www.theverge.com/?p=1009406",
      url: "https://www.theverge.com/ai/1009406/silicon-valley",
      title: "Silicon Valley is falling in line",
      summary: "When the announcement came…",
    });
    expect(entry.publishedAt?.toISOString()).toBe("2026-10-11T18:33:56.000Z");
  });

  it("rejects HTML pages such as bot-check interstitials", () => {
    expect(() => parseFeed("<html><head><title>Security check</title></head><body></body></html>")).toThrow("bukan feed");
  });

  it("reads X statuses from FxTwitter, skipping replies and reposts unless asked", () => {
    expect(parseFxProfileStatuses(FX_STATUSES, "nintendoamerica").map((item) => item.key)).toEqual(["x:2108995985384894532"]);
    const all = parseFxProfileStatuses(FX_STATUSES, "NintendoAmerica", true);
    expect(all).toHaveLength(3);
    expect(all[0]).toMatchObject({ url: "https://x.com/NintendoAmerica/status/2108995985384894532", title: "No tricks, all treats!" });
    expect(all[0].publishedAt?.getTime()).toBe(1791658800 * 1000);
    expect(() => parseFxProfileStatuses({ code: 404, message: "User not found" }, "x")).toThrow("User not found");
  });

  it("reads TikTok profile entries from a yt-dlp flat playlist", () => {
    expect(parseYtDlpFlatPlaylist(YTDLP_TIKTOK)).toEqual([{
      key: "tiktok:7694797676306615583",
      url: "https://www.tiktok.com/@tiktok/video/7694797676306615583",
      title: "this summer gave us pop songs",
      summary: undefined,
      publishedAt: new Date(1791584711 * 1000),
    }]);
    expect(ytDlpSupportsTiktokProfiles("2024.04.09")).toBe(false);
    expect(ytDlpSupportsTiktokProfiles("2026.08.19")).toBe(true);
  });
});

describe("targets and options", () => {
  it("normalizes YouTube, X, TikTok and RSS targets", () => {
    expect(normalizeMonitorTarget("youtube", "https://www.youtube.com/@NintendoAmerica/videos")).toBe("@NintendoAmerica");
    expect(normalizeMonitorTarget("youtube", "https://www.youtube.com/channel/UCGIY_O-8vW4rfX98KlMkvRg")).toBe("UCGIY_O-8vW4rfX98KlMkvRg");
    expect(normalizeMonitorTarget("youtube", "@mokultur")).toBe("@mokultur");
    expect(normalizeMonitorTarget("x", "https://x.com/NintendoAmerica/status/1")).toBe("NintendoAmerica");
    expect(normalizeMonitorTarget("x", "@mokultur_id")).toBe("mokultur_id");
    expect(normalizeMonitorTarget("tiktok", "https://www.tiktok.com/@tiktok?lang=id")).toBe("tiktok");
    expect(normalizeMonitorTarget("rss", "feeds.bbci.co.uk/news/rss.xml")).toBe("https://feeds.bbci.co.uk/news/rss.xml");
    expect(() => normalizeMonitorTarget("youtube", "https://vimeo.com/abc")).toThrow(MonitorInputError);
    expect(() => normalizeMonitorTarget("x", "https://x.com/home")).toThrow(MonitorInputError);
    expect(() => normalizeMonitorTarget("rss", "ftp://example.com/feed")).toThrow(MonitorInputError);
  });

  it("clamps interval and per-run limits", () => {
    expect(normalizeIntervalMinutes(5)).toBe(15);
    expect(normalizeIntervalMinutes(99999)).toBe(1440);
    expect(normalizeMonitorOptions({ maxPerRun: 50, shortsOnly: true, includeReplies: true }, "youtube")).toEqual({ maxPerRun: 10, shortsOnly: true });
    expect(normalizeMonitorOptions({}, "x").maxPerRun).toBe(3);
  });

  it("builds YouTube feed URLs and resolves channel ids from a channel page", () => {
    expect(youtubeFeedUrl("UCGIY_O-8vW4rfX98KlMkvRg")).toBe("https://www.youtube.com/feeds/videos.xml?channel_id=UCGIY_O-8vW4rfX98KlMkvRg");
    expect(youtubeFeedUrl("UCGIY_O-8vW4rfX98KlMkvRg", true)).toBe("https://www.youtube.com/feeds/videos.xml?playlist_id=UUSHGIY_O-8vW4rfX98KlMkvRg");
    expect(extractYoutubeChannelId('<link rel="canonical" href="https://www.youtube.com/channel/UCGIY_O-8vW4rfX98KlMkvRg">')).toBe("UCGIY_O-8vW4rfX98KlMkvRg");
    expect(extractYoutubeChannelId('{"externalId":"UCGIY_O-8vW4rfX98KlMkvRg"}')).toBe("UCGIY_O-8vW4rfX98KlMkvRg");
  });

  it("maps feed items to the same requests as the \"Dari link\" flow", () => {
    const [video] = parseFeed(YOUTUBE_FEED).items;
    expect(itemToContentRequest("youtube", video, { context: "Konteks" })).toEqual({ sourceType: "url", sourceUrl: "https://www.youtube.com/watch?v=98RiQHtCAB8", context: "Konteks" });
    const [tweet] = parseFxProfileStatuses(FX_STATUSES, "NintendoAmerica");
    expect(itemToContentRequest("x", tweet, null)).toEqual({ sourceType: "x", sourceUrl: "https://x.com/NintendoAmerica/status/2108995985384894532" });
    const [article, linked] = parseFeed(RSS_FEED).items;
    const request = itemToContentRequest("rss", article, null);
    expect(request.sourceType).toBe("text");
    expect(request.sourceText).toContain("Sumber: https://www.bbc.co.uk/news/articles/cr93znyk44e1o");
    expect(request.sourceKey).toMatch(/^feed:sha256:[0-9a-f]{64}$/);
    // Same item → same key, so a re-run cannot create a duplicate.
    expect(itemToContentRequest("rss", { ...article, summary: "edited" }, null).sourceKey).toBe(request.sourceKey);
    expect(itemToContentRequest("rss", linked, null)).toEqual({ sourceType: "url", sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
  });
});

describe("network guard and fetchers", () => {
  const publicDns = async () => ["142.250.4.136"];

  it("refuses loopback and private targets, including after a redirect", async () => {
    await expect(assertPublicUrl("http://127.0.0.1/feed")).rejects.toThrow(MonitorInputError);
    await expect(assertPublicUrl("http://localhost:3005/api")).rejects.toThrow(MonitorInputError);
    await expect(assertPublicUrl("https://intranet.example/feed", async () => ["10.0.0.4"])).rejects.toThrow(MonitorInputError);
    const fetchStub = (async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } })) as unknown as typeof fetch;
    await expect(fetchMonitorItems({ kind: "rss", target: "https://feeds.example/rss", options: {} }, { fetch: fetchStub, resolveHost: publicDns }))
      .rejects.toThrow(MonitorInputError);
  });

  it("resolves a YouTube handle once, then reads the Shorts feed", async () => {
    const requested: string[] = [];
    const fetchStub = (async (url: string) => {
      requested.push(url);
      if (url.includes("/@")) return new Response('<link rel="canonical" href="https://www.youtube.com/channel/UCGIY_O-8vW4rfX98KlMkvRg">');
      return new Response(YOUTUBE_FEED);
    }) as unknown as typeof fetch;
    const result = await fetchMonitorItems({ kind: "youtube", target: "@NintendoAmerica", options: { shortsOnly: true } }, { fetch: fetchStub, resolveHost: publicDns });
    expect(requested).toEqual(["https://www.youtube.com/@NintendoAmerica", "https://www.youtube.com/feeds/videos.xml?playlist_id=UUSHGIY_O-8vW4rfX98KlMkvRg"]);
    expect(result.optionsPatch).toEqual({ channelId: "UCGIY_O-8vW4rfX98KlMkvRg" });
    expect(result.feedTitle).toBe("Nintendo of America · Shorts");
    expect(result.items).toHaveLength(2);
  });

  it("reports TikTok as unavailable when yt-dlp is not enabled", async () => {
    await expect(fetchMonitorItems({ kind: "tiktok", target: "tiktok", options: {} }, { fetch })).rejects.toThrow("TikTok belum aktif");
    const result = await fetchMonitorItems({ kind: "tiktok", target: "tiktok", options: {} }, { fetch, runYtDlp: async (args) => {
      expect(args).toContain("--flat-playlist");
      return JSON.stringify(YTDLP_TIKTOK);
    } });
    expect(result.items.map((item) => item.key)).toEqual(["tiktok:7694797676306615583"]);
  });
});

const item = (key: string, hoursAgo: number, now: Date, url = `https://www.youtube.com/watch?v=${key.padEnd(11, "x").slice(0, 11)}`): FeedItem =>
  ({ key, url, title: `Item ${key}`, publishedAt: new Date(now.getTime() - hoursAgo * 3_600_000) });

describe("run planning", () => {
  const now = new Date("2026-10-12T10:00:00Z");
  const createdAt = new Date("2026-10-12T00:00:00Z");
  const items = [item("a", 1, now), item("b", 2, now), item("c", 3, now), item("d", 4, now), item("old", 48, now)];

  it("first run marks existing items as seen without creating content", () => {
    const plan = planMonitorRun({ kind: "youtube", createdAt, initializedAt: null, lastSeenAt: null, options: { autoContent: true } }, items, new Set());
    expect(plan.initializes).toBe(true);
    expect(plan.candidates).toEqual([]);
    expect(plan.seen).toHaveLength(5);
    expect(plan.lastSeenAt?.toISOString()).toBe(items[0].publishedAt!.toISOString());
  });

  it("first run with \"ambil 3 terbaru\" takes only the newest three", () => {
    const plan = planMonitorRun({ kind: "youtube", createdAt, initializedAt: null, lastSeenAt: null, options: { backfill: true, maxPerRun: 10, autoContent: true } }, [...items].reverse(), new Set());
    expect(plan.candidates.map((entry) => entry.key)).toEqual(["a", "b", "c"]);
    expect(plan.seen.map((entry) => entry.key)).toEqual(["d", "old"]);
  });

  it("later runs skip seen keys and items older than the monitor", () => {
    const plan = planMonitorRun({ kind: "youtube", createdAt, initializedAt: createdAt, lastSeenAt: null, options: { maxPerRun: 2, autoContent: true } }, items, new Set(["b"]));
    expect(plan.candidates.map((entry) => entry.key)).toEqual(["a", "c", "d"]);
    expect(plan.limit).toBe(2);
    expect(plan.seen.map((entry) => entry.key)).toEqual(["old"]);
  });
});

describe("keywords", () => {
  const now = new Date("2026-10-12T10:00:00Z");
  const createdAt = new Date("2026-10-12T00:00:00Z");
  const news = (key: string, title: string, summary = "") => ({ key, title, summary, publishedAt: new Date(now.getTime() - 3_600_000) });

  it("are normalized from text or a list", () => {
    expect(normalizeMonitorKeywords("Game, ANIME ;esports\nMobile  Legends, game, x")).toEqual(["game", "anime", "esports", "mobile legends"]);
    expect(normalizeMonitorKeywords(["One Piece", " ", "one piece"])).toEqual(["one piece"]);
    expect(normalizeMonitorOptions({ keywords: "game, anime" }, "rss").keywords).toEqual(["game", "anime"]);
    expect(normalizeMonitorOptions({ keywords: "" }, "rss").keywords).toBeUndefined();
  });

  it("match at the start of a word, in the title or the summary", () => {
    expect(matchesMonitorKeywords({ title: "Games terbaik 2026" }, ["game"])).toBe(true);
    expect(matchesMonitorKeywords({ title: "Review gameplay baru" }, ["game"])).toBe(true);
    expect(matchesMonitorKeywords({ title: "Avengers: Endgame tayang ulang" }, ["game"])).toBe(false);
    expect(matchesMonitorKeywords({ title: "Harga HP turun", summary: "Cocok untuk main Mobile Legends" }, ["mobile legends"])).toBe(true);
    expect(matchesMonitorKeywords({ title: "Apa saja" }, undefined)).toBe(true);
    expect(matchesMonitorKeywords({ title: "C++ (bahasa)" }, ["c++"])).toBe(true);
  });

  it("items without a keyword are only seen, never content", () => {
    const items = [news("a", "Anime baru diumumkan"), news("b", "Harga cabai naik"), news("c", "Turnamen esports akhir pekan")];
    const plan = planMonitorRun({ kind: "rss", createdAt, initializedAt: createdAt, lastSeenAt: null, options: { keywords: ["anime", "esports"] } }, items, new Set());
    expect(plan.candidates.map((entry) => entry.key).sort()).toEqual(["a", "c"]);
    expect(plan.seen.map((entry) => entry.key)).toEqual(["b"]);
    const first = planMonitorRun({ kind: "rss", createdAt, initializedAt: null, lastSeenAt: null, options: { keywords: ["anime"], backfill: true } }, items, new Set());
    expect(first.candidates.map((entry) => entry.key)).toEqual(["a"]);
    expect(first.seen.map((entry) => entry.key).sort()).toEqual(["b", "c"]);
  });
});

describe("scheduling", () => {
  const now = new Date("2026-10-12T10:00:00Z");
  const monitor = (patch: Partial<SourceMonitor>): SourceMonitor => ({
    id: "srcmon_1", label: "Nintendo", kind: "youtube", target: "UCGIY_O-8vW4rfX98KlMkvRg", isActive: true, intervalMinutes: 60,
    options: { maxPerRun: 3, autoContent: true }, nextCheckAt: null, lastCheckedAt: null, lastSeenAt: null, lastError: null, initializedAt: null,
    createdBy: "usr_1", createdAt: new Date("2026-10-12T00:00:00Z"), updatedAt: now, ...patch,
  });

  it("selects due monitors, oldest first, ignoring paused ones", () => {
    const due = selectDueMonitors([
      monitor({ id: "later", nextCheckAt: new Date(now.getTime() + 60_000) }),
      monitor({ id: "paused", isActive: false, nextCheckAt: null }),
      monitor({ id: "b", nextCheckAt: new Date(now.getTime() - 60_000) }),
      monitor({ id: "a", nextCheckAt: new Date(now.getTime() - 120_000) }),
      monitor({ id: "new", nextCheckAt: null }),
    ], now);
    expect(due.map((entry) => entry.id)).toEqual(["new", "a", "b"]);
    expect(isMonitorDue(monitor({ nextCheckAt: now }), now)).toBe(true);
  });

  it("schedules the next poll between 30 seconds and 5 minutes, or not at all", () => {
    expect(nextPollAt([], now)).toBeNull();
    expect(nextPollAt([monitor({ isActive: false })], now)).toBeNull();
    expect(nextPollAt([monitor({ nextCheckAt: new Date(now.getTime() + 3_600_000) })], now)?.getTime()).toBe(now.getTime() + 300_000);
    expect(nextPollAt([monitor({ nextCheckAt: new Date(now.getTime() + 120_000) })], now)?.getTime()).toBe(now.getTime() + 120_000);
    expect(nextPollAt([monitor({ nextCheckAt: new Date(now.getTime() - 1) })], now)?.getTime()).toBe(now.getTime() + 30_000);
  });

  it("keeps exactly one pending poll job", () => {
    expect(planPollJobs([], now)).toEqual({ insert: true, remove: [] });
    expect(planPollJobs([{ id: "j1", scheduledAt: new Date(now.getTime() - 1000) }], now)).toEqual({ insert: false, remove: [] });
    expect(planPollJobs([
      { id: "late", scheduledAt: new Date(now.getTime() + 600_000) },
      { id: "later", scheduledAt: new Date(now.getTime() + 900_000) },
    ], now)).toEqual({ insert: false, advance: { id: "late", at: now }, remove: ["later"] });
  });
});

/** In-memory SourceMonitorStore: the poll job never touches MySQL in tests. */
function memoryStore(monitors: SourceMonitor[]) {
  const items: SourceMonitorItemRow[] = [];
  const jobs: Array<{ id: string; scheduledAt: Date; status: string }> = [];
  const calls = { pruned: 0 };
  const store: SourceMonitorStore = {
    async listActiveMonitors() { return monitors.filter((monitor) => monitor.isActive).map((monitor) => ({ ...monitor })); },
    async updateMonitor(id, patch) { Object.assign(monitors.find((monitor) => monitor.id === id)!, patch); },
    async seenItemKeys(monitorId, keys) { return new Set(items.filter((row) => row.monitorId === monitorId && keys.includes(row.itemKey)).map((row) => row.itemKey)); },
    async recordItems(rows) { for (const row of rows) if (!items.some((existing) => existing.monitorId === row.monitorId && existing.itemKey === row.itemKey)) items.push(row); },
    async pendingPollJobs() { return jobs.filter((job) => job.status === "pending"); },
    async insertPollJob(at) { jobs.push({ id: `job_${jobs.length + 1}`, scheduledAt: at, status: "pending" }); },
    async reschedulePollJob(id, at) { jobs.find((job) => job.id === id)!.scheduledAt = at; },
    async removePollJobs(ids) { for (const id of ids) jobs.splice(jobs.findIndex((job) => job.id === id), 1); },
    async pruneCompletedPollJobs() { calls.pruned++; },
  };
  return { store, items, jobs, calls };
}

describe("source-monitor.poll job", () => {
  const start = new Date("2026-10-12T10:00:00Z");
  const baseMonitor = (): SourceMonitor => ({
    id: "srcmon_yt", label: "Nintendo", kind: "youtube", target: "UCGIY_O-8vW4rfX98KlMkvRg", isActive: true, intervalMinutes: 60,
    options: { maxPerRun: 2, autoContent: true }, nextCheckAt: start, lastCheckedAt: null, lastSeenAt: null, lastError: null, initializedAt: null,
    createdBy: "usr_1", createdAt: new Date("2026-10-12T09:00:00Z"), updatedAt: start,
  });

  function harness(monitors: SourceMonitor[], feed: () => FeedItem[] | Promise<FeedItem[]>) {
    const memory = memoryStore(monitors);
    const contents = new Map<string, { id: string; createdBy: string }>();
    let clock = start;
    const deps: SourceMonitorPollDeps = {
      store: memory.store,
      fetchItems: async () => ({ items: await feed() }),
      async createContent(request) {
        // Mirrors contents.source_key uniqueness: the same source returns the existing row.
        const key = request.sourceKey || request.sourceUrl!;
        const existing = contents.get(key);
        if (existing) return { content: existing, created: false };
        const content = { id: `cnt_${contents.size + 1}`, createdBy: request.createdBy };
        contents.set(key, content);
        return { content, created: true };
      },
      now: () => clock,
    };
    return { ...memory, contents, deps, advance(ms: number) { clock = new Date(clock.getTime() + ms); } };
  }

  it("a workspace whose Sumber otomatis switch is off: its monitors are skipped and not scheduled; on again, they run", async () => {
    const monitor = { ...baseMonitor(), workspaceId: "ws_off" } as SourceMonitor;
    let pausedSet = new Set(["ws_off"]);
    const h = harness([monitor], () => [item("a", 30, start)]);
    h.store.pausedWorkspaces = async () => pausedSet;
    const off = await runSourceMonitorPoll(h.deps);
    expect(off.results).toEqual([]);
    expect(off.nextPollAt).toBeNull();
    expect(monitor.lastCheckedAt).toBeNull();
    pausedSet = new Set();
    const on = await runSourceMonitorPoll(h.deps);
    expect(on.results).toHaveLength(1);
    expect(monitor.lastCheckedAt).toEqual(start);
  });

  it("primes on the first run, then creates only new items up to maxPerRun", async () => {
    const monitor = baseMonitor();
    let feed = [item("old1", 30, start), item("old2", 40, start)];
    const h = harness([monitor], () => feed);

    const first = await runSourceMonitorPoll(h.deps);
    expect(first.results[0]).toMatchObject({ created: 0, seen: 2 });
    expect(h.contents.size).toBe(0);
    expect(monitor.initializedAt).toEqual(start);
    expect(monitor.nextCheckAt).toEqual(new Date(start.getTime() + 3_600_000));
    expect(h.jobs).toHaveLength(1);
    expect(h.jobs[0].scheduledAt).toEqual(new Date(start.getTime() + 300_000));

    // Not due yet: nothing is fetched, the single pending job is kept.
    h.advance(300_000);
    const idle = await runSourceMonitorPoll(h.deps);
    expect(idle.results).toEqual([]);
    expect(h.jobs.filter((job) => job.status === "pending")).toHaveLength(1);

    h.advance(3_600_000);
    feed = [item("new1", 0.1, start), item("new2", 0.2, start), item("new3", 0.3, start), ...feed];
    const second = await runSourceMonitorPoll(h.deps);
    expect(second.results[0]).toMatchObject({ created: 2, skipped: 1 });
    expect([...h.contents.values()].every((content) => content.createdBy === "srcmon:srcmon_yt")).toBe(true);
    expect(h.items.filter((row) => row.status === "created").map((row) => row.itemKey)).toEqual(["new1", "new2"]);
    expect(h.items.find((row) => row.itemKey === "new3")?.status).toBe("skipped");

    // Same feed again: everything is remembered, nothing new is created.
    h.advance(3_600_000);
    const third = await runSourceMonitorPoll(h.deps);
    expect(third.results[0]).toMatchObject({ created: 0, skipped: 0, seen: 0 });
    expect(h.contents.size).toBe(2);
    expect(h.calls.pruned).toBe(4);
  });

  it("Draft sumber (default): lists new items with their summary, never makes content", async () => {
    const monitor = { ...baseMonitor(), kind: "rss", target: "https://feeds.example/rss", options: { keywords: ["anime"] } } as SourceMonitor;
    const news = (key: string, hoursAgo: number, title: string): FeedItem => ({ key, url: `https://news.example/${key}`, title, summary: `Ringkasan ${key}`, publishedAt: new Date(start.getTime() - hoursAgo * 3_600_000) });
    let feed = [news("a1", 1, "Anime baru diumumkan"), news("x1", 2, "Harga cabai"), news("a2", 3, "Film anime tayang")];
    const h = harness([monitor], () => feed);

    // First check: the newest matching items are listed right away (no content).
    const first = await runSourceMonitorPoll(h.deps);
    expect(first.results[0]).toMatchObject({ listed: 2, created: 0 });
    expect(h.contents.size).toBe(0);
    expect(h.items.filter((row) => row.status === "inbox").map((row) => [row.itemKey, row.summary])).toEqual([["a1", "Ringkasan a1"], ["a2", "Ringkasan a2"]]);
    expect(h.items.find((row) => row.itemKey === "x1")?.status).toBe("seen");

    h.advance(3_600_000);
    feed = [news("a3", 0.1, "Anime musim depan"), ...feed];
    const second = await runSourceMonitorPoll(h.deps);
    expect(second.results[0]).toMatchObject({ listed: 1, created: 0 });
    expect(h.contents.size).toBe(0);
  });

  it("de-duplicates against content that already exists for the same source", async () => {
    const monitor = { ...baseMonitor(), initializedAt: start };
    const h = harness([monitor], () => [item("dup", 0.1, start)]);
    h.contents.set("https://www.youtube.com/watch?v=dupxxxxxxxx", { id: "cnt_manual", createdBy: "usr_1" });
    const run = await runSourceMonitorPoll(h.deps);
    expect(run.results[0]).toMatchObject({ created: 0, existing: 1 });
    expect(h.items[0]).toMatchObject({ status: "existing", contentId: "cnt_manual" });
  });

  it("records fetch errors and still reschedules the poll", async () => {
    const monitor = baseMonitor();
    const h = harness([monitor], () => { throw new Error("Sumber merespons 503."); });
    const run = await runSourceMonitorPoll(h.deps);
    expect(run.results[0].error).toBe("Sumber merespons 503.");
    expect(monitor.lastError).toBe("Sumber merespons 503.");
    expect(monitor.lastCheckedAt).toEqual(start);
    expect(monitor.initializedAt).toBeNull();
    expect(h.jobs).toHaveLength(1);
  });

  it("stops the chain when no monitor is active", async () => {
    const h = harness([{ ...baseMonitor(), isActive: false }], () => []);
    const run = await runSourceMonitorPoll(h.deps);
    expect(run.nextPollAt).toBeNull();
    expect(h.jobs).toHaveLength(0);
  });

  it("does not add a second pending job when one is already queued", async () => {
    const memory = memoryStore([]);
    await ensureSourceMonitorPoll(memory.store, start);
    await ensureSourceMonitorPoll(memory.store, new Date(start.getTime() + 60_000));
    expect(memory.jobs).toHaveLength(1);
    await ensureSourceMonitorPoll(memory.store, new Date(start.getTime() - 60_000));
    expect(memory.jobs).toHaveLength(1);
    expect(memory.jobs[0].scheduledAt).toEqual(new Date(start.getTime() - 60_000));
  });
});

describe("shared content creation", () => {
  it("rejects unsupported links before touching the database", async () => {
    const engine = new ContentEngine();
    await expect(engine.createFromSource({ sourceType: "url", sourceUrl: "https://example.com/post", createdBy: "srcmon:x" })).rejects.toBeInstanceOf(ContentInputError);
    await expect(engine.createFromSource({ sourceType: "x", sourceUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", createdBy: "u" })).rejects.toBeInstanceOf(ContentInputError);
    await expect(engine.createFromSource({ sourceType: "text", sourceText: "  ", createdBy: "u" })).rejects.toThrow("Source text is required");
    await expect(engine.createFromSource({ sourceType: "upload", createdBy: "u" })).rejects.toBeInstanceOf(ContentInputError);
  });
});

it("per-source outputs: shape is normalized; the worker creates them before processing once", async () => {
  const { normalizeMonitorOptions, normalizeMonitorOutputs } = await import("../packages/source-adapters/src/monitors");
  expect(normalizeMonitorOutputs([{ format: "single", templateId: "tmpl_mokultur_single_image" }, { format: "single", templateId: "tmpl_x_y" }, { format: "gif", templateId: "tmpl_a" }, { format: "video", templateId: "javascript:1" }]))
    .toEqual([{ format: "single", templateId: "tmpl_mokultur_single_image" }]);
  expect(normalizeMonitorOptions({ outputs: [] }, "rss").outputs).toBeUndefined();
  const { createMonitorContent } = await import("../apps/worker/src/source-monitor");
  const calls: string[] = [];
  const engine: any = {
    createFromSource: async (request: any) => { calls.push(`create enqueue=${request.enqueueProcessing ?? "default"}`); return { created: true, content: { id: "cnt_1", title: "Judul" } }; },
    createOutput: async (input: any) => { calls.push(`output ${input.type} ${input.templateId}`); return { id: "out_1", type: input.type }; },
    enqueueJob: async (type: string) => { calls.push(`job ${type}`); return { id: "job_1" }; },
  };
  await createMonitorContent({ sourceType: "url", sourceUrl: "https://example.com/a", createdBy: "srcmon:1", outputs: [{ format: "single", templateId: "tmpl_mokultur_single_image" }, { format: "video", templateId: "tmpl_mokultur_music_lyrics" }] } as any, engine);
  expect(calls).toEqual(["create enqueue=false", "output carousel tmpl_mokultur_single_image", "output video tmpl_mokultur_music_lyrics", "job content.process"]);
  calls.length = 0;
  await createMonitorContent({ sourceType: "url", sourceUrl: "https://example.com/b", createdBy: "srcmon:1" } as any, engine);
  expect(calls).toEqual(["create enqueue=default"]);
});
