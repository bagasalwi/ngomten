import { describe, expect, it } from "bun:test";
import fixture from "./fixtures/anilist_airing_week.json";
import {
  AIRING_QUERY,
  ANILIST_USER_AGENT,
  AniListError,
  fetchAiringWeek,
  fetchAnilistCover,
  groupShows,
  isAnilistImageUrl,
  parseAiringPage,
  parseAnimeMedia,
  selectShows,
  type AiringEpisode,
  type WeeklyShow,
} from "../packages/source-adapters/src/anilist";
import {
  WEEKLY_RELEASE_DEFAULTS,
  WEEKLY_RUN_MAX_ATTEMPTS,
  WEEKLY_RUN_STALE_MS,
  buildWeeklyReleaseSlides,
  claimWeeklyReleaseRun,
  decideClaim,
  episodeLabel,
  formatWeekRange,
  nextWeeklyPollAt,
  nextWeeklyRunAt,
  normalizeWeeklyReleaseSettings,
  parseWeeklyReleaseInput,
  resolveWeeklyReleaseTemplate,
  weekWindowForKey,
  weekWindowWib,
  weeklyReleaseSourceText,
  weeklyReleaseTemplateChoices,
  weeklyReleaseTitle,
  wibParts,
  type WeeklyReleaseRun,
  type WeeklyReleaseSettingsRow,
  type WeeklyReleaseStore,
} from "../packages/content-engine/src/weekly-releases";
import { nextRunAfter, runWeeklyRelease, runWeeklyReleasesPoll, type WeeklyDraftInput, type WeeklyReleaseDeps } from "../apps/worker/src/weekly-releases";

// tests/fixtures/anilist_airing_week.json: page 1 (50 episodes) of the airing query for the week of
// Monday 26 Oct 2026, recorded once from graphql.anilist.co. Tests never call AniList.
const PAGE = fixture as any;
const WEEK = weekWindowForKey("2026-10-26")!;

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

describe("AniList data", () => {
  const page = parseAiringPage(PAGE);

  it("reads every episode of the recorded page and whether more pages follow", () => {
    expect(page.episodes.length).toBe(50);
    expect(page.hasNextPage).toBe(true);
  });

  it("keeps the fields a page needs: titles, studio, sequel, cover on AniList's host", () => {
    const bleach = page.episodes.find((entry) => entry.media.id === PAGE.data.Page.airingSchedules.find((item: any) => item.media.title.english?.startsWith("BLEACH")).media.id)!;
    expect(bleach.media.titleEnglish).toStartWith("BLEACH: Thousand-Year Blood War");
    expect(bleach.media.titleRomaji.length).toBeGreaterThan(0);
    expect(bleach.media.format).toBe("TV");
    expect(bleach.media.isAdult).toBe(false);
    expect(bleach.media.studio).toBe("PIERROT FILMS");
    expect(bleach.media.isSequel).toBe(true);
    expect(bleach.media.popularity).toBe(97190);
    expect(bleach.episode).toBe(10);
    expect(bleach.media.url).toBe(`https://anilist.co/anime/${bleach.media.id}`);
    expect(isAnilistImageUrl(bleach.media.coverUrl)).toBe(true);
    expect(bleach.media.coverUrl).toContain("/anilistcdn/media/anime/cover/");
  });

  it("drops broken entries, treats a missing isAdult as adult and refuses covers from elsewhere", () => {
    const parsed = parseAiringPage({ data: { Page: { pageInfo: { hasNextPage: false }, airingSchedules: [
      { airingAt: 1792951200, episode: 1, media: null },
      { airingAt: null, episode: 1, media: { id: 1, title: { romaji: "A" } } },
      { airingAt: 1792951200, episode: 2, media: { id: 2, title: { romaji: "B" }, format: "TV", coverImage: { extraLarge: "https://evil.example/x.jpg", large: "http://s4.anilist.co/x.jpg" } } },
    ] } } });
    expect(parsed.episodes.length).toBe(1);
    expect(parsed.episodes[0].media.isAdult).toBe(true);
    expect(parsed.episodes[0].media.coverUrl).toBe("");
    expect(parsed.hasNextPage).toBe(false);
    expect(parseAnimeMedia({ id: 5, title: {} })).toBeNull();
  });

  it("says why AniList refused", () => {
    expect(() => parseAiringPage({ errors: [{ message: "Max query complexity" }], data: null })).toThrow("Max query complexity");
    expect(() => parseAiringPage({ data: {} })).toThrow(AniListError);
  });

  it("accepts only https covers on s4.anilist.co", () => {
    expect(isAnilistImageUrl("https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1.jpg")).toBe(true);
    expect(isAnilistImageUrl("https://s4.anilist.co.evil.com/x.jpg")).toBe(false);
    expect(isAnilistImageUrl("https://anilist.co/x.jpg")).toBe(false);
    expect(isAnilistImageUrl("https://user:pw@s4.anilist.co/x.jpg")).toBe(false);
    expect(isAnilistImageUrl("https://s4.anilist.co:8443/x.jpg")).toBe(false);
  });
});

describe("AniList requests", () => {
  const schedules = PAGE.data.Page.airingSchedules;
  const page1 = { data: { Page: { pageInfo: { currentPage: 1, hasNextPage: true }, airingSchedules: schedules.slice(0, 30) } } };
  const page2 = { data: { Page: { pageInfo: { currentPage: 2, hasNextPage: false }, airingSchedules: schedules.slice(30) } } };

  it("sends one paginated query with the week's bounds and a User-Agent, pausing between pages", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const sleeps: number[] = [];
    const fetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return jsonResponse(calls.length === 1 ? page1 : page2);
    }) as unknown as typeof globalThis.fetch;
    const episodes = await fetchAiringWeek(WEEK, { fetch, sleep: async (ms) => { sleeps.push(ms); } });
    expect(episodes.length).toBe(50);
    expect(calls.length).toBe(2);
    expect(calls[0].url).toBe("https://graphql.anilist.co");
    expect(calls[0].init.method).toBe("POST");
    expect((calls[0].init.headers as Record<string, string>)["User-Agent"]).toBe(ANILIST_USER_AGENT);
    const bodies = calls.map((call) => JSON.parse(String(call.init.body)));
    expect(bodies[0].query).toBe(AIRING_QUERY);
    // airingAt_greater is strict: Monday 00:00 WIB minus one second; airingAt_lesser is the next Monday.
    expect(bodies[0].variables).toEqual({ page: 1, perPage: 50, from: 1792947599, to: 1793552400 });
    expect(bodies[1].variables.page).toBe(2);
    expect(sleeps).toEqual([1000]);
  });

  it("waits once for a 429's Retry-After, then gives up on a second one", async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const once = (async () => (++calls === 1 ? jsonResponse({}, 429, { "retry-after": "2" }) : jsonResponse(page2))) as unknown as typeof globalThis.fetch;
    expect((await fetchAiringWeek(WEEK, { fetch: once, sleep: async (ms) => { sleeps.push(ms); } })).length).toBe(20);
    expect(sleeps).toEqual([2000]);
    const always = (async () => jsonResponse({}, 429, { "retry-after": "2" })) as unknown as typeof globalThis.fetch;
    await expect(fetchAiringWeek(WEEK, { fetch: always, sleep: async () => {} })).rejects.toThrow("429");
    const slow = (async () => jsonResponse({}, 429, { "retry-after": "600" })) as unknown as typeof globalThis.fetch;
    await expect(fetchAiringWeek(WEEK, { fetch: slow, sleep: async () => {} })).rejects.toThrow("429");
    const down = (async () => jsonResponse({}, 500)) as unknown as typeof globalThis.fetch;
    await expect(fetchAiringWeek(WEEK, { fetch: down, sleep: async () => {} })).rejects.toThrow("500");
  });

  it("downloads covers only from AniList's host, redirects included", async () => {
    const seen: string[] = [];
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const fetch = (async (url: string) => {
      seen.push(url);
      if (url.endsWith("/moved.jpg")) return new Response(null, { status: 302, headers: { location: "https://evil.example/x.jpg" } });
      return new Response(jpeg, { status: 200, headers: { "content-type": "image/jpeg" } });
    }) as unknown as typeof globalThis.fetch;
    const deps = { fetch, resolveHost: async () => ["104.26.0.1"] };
    const image = await fetchAnilistCover("https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1.jpg", deps);
    expect(image.mimeType).toBe("image/jpeg");
    expect(image.bytes.byteLength).toBe(4);
    await expect(fetchAnilistCover("https://evil.example/x.jpg", deps)).rejects.toThrow("bukan dari AniList");
    await expect(fetchAnilistCover("https://s4.anilist.co/moved.jpg", deps)).rejects.toThrow("luar AniList");
    expect(seen).not.toContain("https://evil.example/x.jpg");
  });
});

describe("the week in WIB", () => {
  it("runs Monday 00:00 to Sunday 23:59:59 in Asia/Jakarta", () => {
    const week = weekWindowWib(new Date("2026-10-28T10:00:00Z"));
    expect(week.weekKey).toBe("2026-10-26");
    expect(week.from.toISOString()).toBe("2026-10-25T17:00:00.000Z");
    expect(week.to.toISOString()).toBe("2026-11-01T17:00:00.000Z");
    // Sunday 23:59 WIB is still this week; Monday 00:00 WIB is the next one; Sunday 20:00 UTC is Monday in WIB.
    expect(weekWindowWib(new Date("2026-11-01T16:59:59Z")).weekKey).toBe("2026-10-26");
    expect(weekWindowWib(new Date("2026-11-01T17:00:00Z")).weekKey).toBe("2026-11-02");
    expect(weekWindowWib(new Date("2026-10-25T17:00:00Z")).weekKey).toBe("2026-10-26");
    expect(weekWindowWib(new Date("2026-10-25T16:59:59Z")).weekKey).toBe("2026-10-19");
  });

  it("week keys are real Mondays", () => {
    expect(weekWindowForKey("2026-10-26")?.from.toISOString()).toBe("2026-10-25T17:00:00.000Z");
    expect(weekWindowForKey("2026-10-27")).toBeNull();
    expect(weekWindowForKey("2026-02-30")).toBeNull();
    expect(weekWindowForKey("26-10-2026")).toBeNull();
    expect(weekWindowForKey(undefined)).toBeNull();
  });

  it("writes the range, the title and airing times the Indonesian way", () => {
    expect(formatWeekRange(WEEK)).toBe("26 Okt–1 Nov 2026");
    expect(formatWeekRange(WEEK, false)).toBe("26 Okt–1 Nov");
    expect(formatWeekRange(weekWindowForKey("2026-11-02")!)).toBe("2–8 Nov 2026");
    expect(formatWeekRange(weekWindowForKey("2025-12-29")!)).toBe("29 Des 2025–4 Jan 2026");
    expect(weeklyReleaseTitle(WEEK)).toBe("Tayang minggu ini · 26 Okt–1 Nov 2026");
    // 1792951200 = 25 Oct 18:00 UTC = Senin 26 Okt 01.00 WIB.
    expect(wibParts(1792951200)).toEqual({ weekday: "Senin", date: "26 Okt", time: "01.00" });
    expect(wibParts(Date.parse("2026-11-01T16:30:00Z") / 1000)).toEqual({ weekday: "Minggu", date: "1 Nov", time: "23.30" });
  });

  it("schedules the next weekday and time in WIB, strictly after now", () => {
    const monday7 = { weekday: 1, time: "07:00" };
    expect(nextWeeklyRunAt(monday7, new Date("2026-10-28T10:00:00Z")).toISOString()).toBe("2026-11-02T00:00:00.000Z");
    expect(nextWeeklyRunAt(monday7, new Date("2026-11-01T23:59:00Z")).toISOString()).toBe("2026-11-02T00:00:00.000Z");
    expect(nextWeeklyRunAt(monday7, new Date("2026-11-02T00:00:00Z")).toISOString()).toBe("2026-11-09T00:00:00.000Z");
    // Sunday 23:30 WIB is Sunday 16:30 UTC.
    expect(nextWeeklyRunAt({ weekday: 7, time: "23:30" }, new Date("2026-10-28T10:00:00Z")).toISOString()).toBe("2026-11-01T16:30:00.000Z");
    // Bad values fall back to Monday 07:00.
    expect(nextWeeklyRunAt({ weekday: 9, time: "25:00" }, new Date("2026-10-28T10:00:00Z")).toISOString()).toBe("2026-11-02T00:00:00.000Z");
  });
});

describe("ranking and filtering", () => {
  const shows = groupShows(parseAiringPage(PAGE).episodes);

  it("groups a week's episodes per anime, keeping the first airing", () => {
    expect(shows.length).toBe(48);
    const double = shows.find((show) => show.media.titleRomaji === "Sister Breeder")!;
    expect(double.episodes).toEqual([5, 6]);
    const repeat = shows.find((show) => show.media.titleEnglish === "YU-SANCHi! from YU-HACHi")!;
    expect(repeat.episodes).toEqual([7, 8]);
    expect(repeat.airingAt).toBe(Math.min(...PAGE.data.Page.airingSchedules.filter((item: any) => item.media.id === repeat.media.id).map((item: any) => item.airingAt)));
  });

  it("keeps the most popular TV and ONA series, never adult ones, in airing order", () => {
    const picked = selectShows(shows, { maxItems: 8 });
    expect(picked.length).toBe(8);
    expect(picked.every((show) => ["TV", "ONA"].includes(show.media.format) && !show.media.isAdult)).toBe(true);
    expect(new Set(picked.map((show) => show.media.popularity))).toEqual(new Set([97190, 72749, 52537, 38921, 36948, 32398, 27253, 26132]));
    expect(picked.map((show) => show.airingAt)).toEqual([...picked.map((show) => show.airingAt)].sort((a, b) => a - b));
    expect(selectShows(shows, { maxItems: 500 }).some((show) => show.media.isAdult || show.media.format === "OVA" || show.media.format === "TV_SHORT")).toBe(false);
  });

  it("can leave sequels out", () => {
    const picked = selectShows(shows, { maxItems: 8, skipSequels: true });
    expect(picked.length).toBe(8);
    expect(picked.some((show) => show.media.isSequel)).toBe(false);
    expect(picked.some((show) => show.media.titleEnglish.startsWith("BLEACH"))).toBe(false);
    expect(picked.some((show) => show.media.popularity === 72749)).toBe(true);
  });
});

describe("settings", () => {
  const usable = ["tmpl_classic_white_images", "tmpl_stiker_kyc"];

  it("normalizes stored options and fills the defaults", () => {
    expect(normalizeWeeklyReleaseSettings(undefined, undefined)).toEqual({ ...WEEKLY_RELEASE_DEFAULTS });
    expect(normalizeWeeklyReleaseSettings(true, { maxItems: 99, weekday: 0, time: "7:00", templateId: "tmpl_unknown", titleLanguage: "english", skipSequels: true }))
      .toEqual({ enabled: true, templateId: "", maxItems: 15, skipSequels: true, titleLanguage: "english", weekday: 1, time: "07:00" });
  });

  it("checks a save request", () => {
    const ok = { enabled: true, templateId: "tmpl_stiker_kyc", maxItems: 8, skipSequels: false, titleLanguage: "romaji", weekday: 1, time: "07:00" };
    expect(parseWeeklyReleaseInput(ok, usable)).toEqual(ok as any);
    expect(parseWeeklyReleaseInput({ ...ok, maxItems: 2 }, usable)).toEqual({ error: "Jumlah anime 3–15." });
    expect(parseWeeklyReleaseInput({ ...ok, weekday: 8 }, usable)).toHaveProperty("error");
    expect(parseWeeklyReleaseInput({ ...ok, time: "7 pagi" }, usable)).toHaveProperty("error");
    expect(parseWeeklyReleaseInput({ ...ok, templateId: "tmpl_bincang_carousel_foto" }, usable)).toHaveProperty("error");
    expect(parseWeeklyReleaseInput(ok, [])).toHaveProperty("error");
    expect(parseWeeklyReleaseInput({ ...ok, enabled: false, templateId: "" }, [])).not.toHaveProperty("error");
  });

  it("offers only enabled carousels with a photo on every page, and picks one by preference", () => {
    const choices = weeklyReleaseTemplateChoices([
      { id: "tmpl_classic_white_images", name: "Classic White", isActive: true },
      { id: "tmpl_single_image", name: "Single Image", isActive: true },
      { id: "tmpl_bincang_carousel", name: "Ngobrolin · Carousel", isActive: true },
      { id: "tmpl_stiker_kyc", name: "KYC", isActive: false },
    ]);
    expect(choices).toEqual([{ id: "tmpl_classic_white_images", name: "Classic White" }]);
    expect(resolveWeeklyReleaseTemplate("", usable)).toBe("tmpl_stiker_kyc");
    expect(resolveWeeklyReleaseTemplate("tmpl_classic_white_images", usable)).toBe("tmpl_classic_white_images");
    expect(resolveWeeklyReleaseTemplate("tmpl_bincang_carousel_foto", usable)).toBe("tmpl_stiker_kyc");
    expect(resolveWeeklyReleaseTemplate("tmpl_stiker_kyc", [])).toBeNull();
  });
});

describe("slides", () => {
  const shows = selectShows(groupShows(parseAiringPage(PAGE).episodes), { maxItems: 3 });
  const images = new Map(shows.map((show, index) => [show.media.id, `ast_${index}`]));
  const top = [...shows].sort((a, b) => b.media.popularity - a.media.popularity);

  it("labels episodes: premiere, last, of total, several", () => {
    expect(episodeLabel([1], 12)).toBe("Episode 1 · Tayang perdana");
    expect(episodeLabel([12], 12)).toBe("Episode 12 · Terakhir");
    expect(episodeLabel([5], 12)).toBe("Episode 5 dari 12");
    expect(episodeLabel([5], null)).toBe("Episode 5");
    expect(episodeLabel([6, 5], 12)).toBe("Episode 5–6");
    expect(episodeLabel([3, 7], null)).toBe("Episode 3, 7");
    expect(episodeLabel([0], 12)).toBe("");
  });

  it("Mokultur KYC: cover, one numbered page per anime with line breaks, closing with the handle", () => {
    const slides = buildWeeklyReleaseSlides({ templateId: "tmpl_stiker_kyc", window: WEEK, shows, images, instagram: "@mokultur" });
    expect(slides.map((slide) => slide.templateSlideType)).toEqual(["cover", "textImage", "textImage", "textImage", "closing"]);
    expect(slides[0].content).toMatchObject({ badge: "", title: "Anime yang tayang **minggu ini**", subtitle: "26 Okt–1 Nov 2026 · jam tayang WIB", image: images.get(top[0].media.id) });
    expect(slides[0].content).not.toHaveProperty("source");
    const page = slides[1].content;
    expect(page.heading).toBe(shows[0].media.titleRomaji);
    expect(page).not.toHaveProperty("badge");
    expect(page.image).toBe("ast_0");
    expect(page.cropY).toBe(30);
    expect(page.source).toBe("AniList");
    const when = wibParts(shows[0].airingAt);
    expect(String(page.body).split("\n")).toContain(`${when.weekday}, ${when.date} · ${when.time} WIB`);
    expect(slides[4].content).toMatchObject({ cta: "Mau nonton yang **mana** dulu?", handle: "Follow @mokultur" });
  });

  it("Ngobrolin Carousel foto: the week in the cover line, full-bleed covers, a photo on the closing page", () => {
    const slides = buildWeeklyReleaseSlides({ templateId: "tmpl_bincang_carousel_foto", window: WEEK, shows, images, titleLanguage: "english" });
    expect(slides[0].content).toMatchObject({ badge: "Anime · 26 Okt–1 Nov", subtitle: "", source: "AniList" });
    expect(slides[1].content).toMatchObject({ nkPhoto: "penuh", heading: shows[0].media.titleEnglish || shows[0].media.titleRomaji });
    expect(slides[4].content.image).toBe(images.get(top[1].media.id));
    expect(slides[4].content.handle).toBe("");
  });

  it("classic carousels: day and time as the badge, one line of text, a marked closing page for Spotlight", () => {
    const classic = buildWeeklyReleaseSlides({ templateId: "tmpl_classic_white_images", window: WEEK, shows, images });
    const when = wibParts(shows[1].airingAt);
    expect(classic[2].content.badge).toBe(`${when.weekday} · ${when.time} WIB`);
    expect(String(classic[2].content.body)).not.toContain("\n");
    expect(classic[2].content.source).toBe("Sumber: AniList");
    expect(classic[4].content).not.toHaveProperty("pageLayout");
    const spotlight = buildWeeklyReleaseSlides({ templateId: "tmpl_spotlight_images", window: WEEK, shows, images: new Map() });
    expect(spotlight[4].content.pageLayout).toBe(true);
    // A cover that could not be downloaded leaves an empty photo slot.
    expect(spotlight[1].content.image).toBe("");
  });

  it("writes the week's list as the caption material", () => {
    const text = weeklyReleaseSourceText(WEEK, shows);
    expect(text).toStartWith("Anime yang tayang minggu ini, 26 Okt–1 Nov 2026 (jam WIB). Data jadwal: AniList.");
    expect(text).toContain(`1. ${shows[0].media.titleRomaji}`);
    expect(text).toContain(shows[2].media.url);
  });
});

// --- one draft per workspace per week --------------------------------------------------------------

function memoryStore(contents = new Set<string>()) {
  const runs: WeeklyReleaseRun[] = [];
  const settings = new Map<string, WeeklyReleaseSettingsRow>();
  const jobs: Array<{ id: string; scheduledAt: Date }> = [];
  const store: WeeklyReleaseStore & { runs: typeof runs; jobs: typeof jobs; settings: typeof settings; contents: Set<string> } = {
    runs, jobs, settings, contents,
    async getSettings(id) { return settings.get(id) ?? null; },
    async saveSettings(id, value, nextRunAt) { const { enabled, ...options } = value; settings.set(id, { workspaceId: id, enabled, options, nextRunAt }); },
    async enabledSettings() { return [...settings.values()].filter((row) => row.enabled); },
    async setNextRunAt(id, at) { const row = settings.get(id); if (row) row.nextRunAt = at; },
    async findRun(workspaceId, kind, weekKey) { return runs.find((run) => run.workspaceId === workspaceId && run.kind === kind && run.weekKey === weekKey) ?? null; },
    async insertRun(run) {
      if (runs.some((item) => item.workspaceId === run.workspaceId && item.kind === run.kind && item.weekKey === run.weekKey)) return false;
      runs.push({ ...run });
      return true;
    },
    async updateRunIf(id, expected, patch) {
      const run = runs.find((item) => item.id === id);
      if (!run || run.status !== expected.status || run.attempts !== expected.attempts) return false;
      Object.assign(run, patch);
      return true;
    },
    async updateRun(id, patch) { Object.assign(runs.find((item) => item.id === id)!, patch); },
    async recentRuns(workspaceId) { return runs.filter((run) => run.workspaceId === workspaceId); },
    async contentExists(id) { return contents.has(id); },
    async pendingPollJobs() { return jobs; },
    async insertPollJob(at) { jobs.push({ id: `job_${jobs.length + 1}`, scheduledAt: at }); },
    async reschedulePollJob(id, at) { jobs.find((job) => job.id === id)!.scheduledAt = at; },
    async removePollJobs(ids) { for (const id of ids) jobs.splice(jobs.findIndex((job) => job.id === id), 1); },
    async pruneCompletedPollJobs() {},
  };
  return store;
}

describe("runs: one draft per workspace per week", () => {
  const now = new Date("2026-10-26T00:00:00Z");
  const run = (patch: Partial<WeeklyReleaseRun>) => ({ status: "created", attempts: 1, updatedAt: now, ...patch }) as WeeklyReleaseRun;

  it("decides who may make the week again", () => {
    const schedule = { startedBy: "schedule" as const, now, contentExists: true };
    const manual = { startedBy: "manual" as const, now, contentExists: true };
    expect(decideClaim(null, schedule)).toEqual({ claim: true });
    expect(decideClaim(run({}), schedule)).toEqual({ claim: false, reason: "exists" });
    expect(decideClaim(run({}), manual)).toEqual({ claim: false, reason: "exists" });
    // A draft a person deleted is not remade by the schedule; "Buat sekarang" may.
    expect(decideClaim(run({}), { ...schedule, contentExists: false })).toEqual({ claim: false, reason: "deleted" });
    expect(decideClaim(run({}), { ...manual, contentExists: false })).toEqual({ claim: true });
    expect(decideClaim(run({ status: "empty" }), schedule)).toEqual({ claim: false, reason: "empty" });
    expect(decideClaim(run({ status: "empty" }), manual)).toEqual({ claim: true });
    expect(decideClaim(run({ status: "failed", attempts: WEEKLY_RUN_MAX_ATTEMPTS - 1 }), schedule)).toEqual({ claim: true });
    expect(decideClaim(run({ status: "failed", attempts: WEEKLY_RUN_MAX_ATTEMPTS }), schedule)).toEqual({ claim: false, reason: "gave-up" });
    expect(decideClaim(run({ status: "failed", attempts: 9 }), manual)).toEqual({ claim: true });
    expect(decideClaim(run({ status: "running" }), schedule)).toEqual({ claim: false, reason: "busy" });
    expect(decideClaim(run({ status: "running", updatedAt: new Date(now.getTime() - WEEKLY_RUN_STALE_MS - 1) }), schedule)).toEqual({ claim: true });
  });

  it("claims a week once; a second claim waits for the first", async () => {
    const store = memoryStore();
    const first = await claimWeeklyReleaseRun(store, { workspaceId: "ws_1", weekKey: "2026-10-26", startedBy: "schedule", now });
    const second = await claimWeeklyReleaseRun(store, { workspaceId: "ws_1", weekKey: "2026-10-26", startedBy: "manual", now });
    const other = await claimWeeklyReleaseRun(store, { workspaceId: "ws_2", weekKey: "2026-10-26", startedBy: "schedule", now });
    expect(first.claimed).toBe(true);
    expect(second).toMatchObject({ claimed: false, reason: "busy" });
    expect(other.claimed).toBe(true);
    expect(store.runs.length).toBe(2);
    // A failed week is taken over with one more attempt.
    store.runs[0].status = "failed";
    const retry = await claimWeeklyReleaseRun(store, { workspaceId: "ws_1", weekKey: "2026-10-26", startedBy: "schedule", now });
    expect(retry.claimed).toBe(true);
    expect(store.runs[0]).toMatchObject({ status: "running", attempts: 2 });
  });

  function deps(store: ReturnType<typeof memoryStore>, clock: { now: Date }) {
    const drafts: WeeklyDraftInput[] = [];
    let fetches = 0;
    const value: WeeklyReleaseDeps = {
      store,
      fetchWeek: async () => { fetches++; return parseAiringPage(PAGE).episodes as AiringEpisode[]; },
      usableTemplateIds: async () => ["tmpl_classic_white_images"],
      createDraft: async (input) => { drafts.push(input); const id = `cnt_${drafts.length}`; store.contents.add(id); return { contentId: id }; },
      now: () => clock.now,
    };
    return { value, drafts, fetches: () => fetches };
  }

  it("makes the week's draft once, however often it runs", async () => {
    const store = memoryStore();
    const clock = { now };
    const { value, drafts, fetches } = deps(store, clock);
    await store.saveSettings("ws_1", { ...WEEKLY_RELEASE_DEFAULTS, enabled: true, maxItems: 5 }, now, null);
    const first = await runWeeklyRelease({ workspaceId: "ws_1", weekKey: "2026-10-26", startedBy: "schedule" }, value);
    expect(first).toMatchObject({ status: "created", contentId: "cnt_1", itemCount: 5 });
    expect(drafts[0].templateId).toBe("tmpl_classic_white_images");
    expect(drafts[0].window.weekKey).toBe("2026-10-26");
    expect(drafts[0].shows.length).toBe(5);
    expect(store.runs[0]).toMatchObject({ status: "created", contentId: "cnt_1", itemCount: 5, startedBy: "schedule" });
    expect(await runWeeklyRelease({ workspaceId: "ws_1", weekKey: "2026-10-26", startedBy: "schedule" }, value)).toMatchObject({ status: "skipped", reason: "exists", contentId: "cnt_1" });
    expect(await runWeeklyRelease({ workspaceId: "ws_1", weekKey: "2026-10-26", startedBy: "manual" }, value)).toMatchObject({ status: "skipped", reason: "exists" });
    // The person deleted the draft: the schedule leaves it, "Buat sekarang" makes it again.
    store.contents.delete("cnt_1");
    expect(await runWeeklyRelease({ workspaceId: "ws_1", weekKey: "2026-10-26", startedBy: "schedule" }, value)).toMatchObject({ status: "skipped", reason: "deleted" });
    expect(await runWeeklyRelease({ workspaceId: "ws_1", weekKey: "2026-10-26", startedBy: "manual" }, value)).toMatchObject({ status: "created", contentId: "cnt_2" });
    expect(drafts.length).toBe(2);
    expect(fetches()).toBe(2);
  });

  it("records a failure and an empty week", async () => {
    const store = memoryStore();
    const clock = { now };
    const { value } = deps(store, clock);
    const failing = { ...value, fetchWeek: async () => { throw new Error("AniList merespons 500."); } };
    expect(await runWeeklyRelease({ workspaceId: "ws_1", weekKey: "2026-10-26", startedBy: "schedule" }, failing)).toEqual({ status: "failed", error: "AniList merespons 500.", attempts: 1 });
    expect(store.runs[0]).toMatchObject({ status: "failed", error: "AniList merespons 500." });
    const empty = { ...value, fetchWeek: async () => [] };
    expect(await runWeeklyRelease({ workspaceId: "ws_1", weekKey: "2026-10-26", startedBy: "schedule" }, empty)).toEqual({ status: "empty" });
    const none = { ...value, usableTemplateIds: async () => [] };
    expect(await runWeeklyRelease({ workspaceId: "ws_2", weekKey: "2026-10-26", startedBy: "manual" }, none)).toMatchObject({ status: "failed" });
    expect(await runWeeklyRelease({ workspaceId: "ws_1", weekKey: "2026-10-27", startedBy: "manual" }, value)).toEqual({ status: "skipped", reason: "invalid-week" });
  });

  it("the poll runs due workspaces, moves their next time and keeps one poll job", async () => {
    const store = memoryStore();
    const clock = { now: new Date("2026-10-26T00:00:30Z") };
    const { value, drafts } = deps(store, clock);
    await store.saveSettings("ws_due", { ...WEEKLY_RELEASE_DEFAULTS, enabled: true }, new Date("2026-10-26T00:00:00Z"), null);
    await store.saveSettings("ws_later", { ...WEEKLY_RELEASE_DEFAULTS, enabled: true, weekday: 3 }, new Date("2026-10-28T00:00:00Z"), null);
    await store.saveSettings("ws_off", { ...WEEKLY_RELEASE_DEFAULTS, enabled: false }, null, null);
    const result = await runWeeklyReleasesPoll(value);
    expect(result.results.map((item) => [item.workspaceId, item.outcome.status])).toEqual([["ws_due", "created"]]);
    expect(drafts.length).toBe(1);
    expect(store.settings.get("ws_due")!.nextRunAt!.toISOString()).toBe("2026-11-02T00:00:00.000Z");
    expect(result.nextPollAt!.toISOString()).toBe("2026-10-28T00:00:00.000Z");
    expect(store.jobs.length).toBe(1);
    // A second poll at the same moment changes nothing and still leaves one job.
    await runWeeklyReleasesPoll(value);
    expect(drafts.length).toBe(1);
    expect(store.jobs.length).toBe(1);
  });

  it("retries a failed week within the hour while tries are left, else waits for the next slot", () => {
    const settings = { ...WEEKLY_RELEASE_DEFAULTS, enabled: true };
    const at = new Date("2026-10-26T00:00:30Z");
    expect(nextRunAfter({ status: "failed", error: "x", attempts: 1 }, settings, at).toISOString()).toBe("2026-10-26T01:00:30.000Z");
    expect(nextRunAfter({ status: "failed", error: "x", attempts: WEEKLY_RUN_MAX_ATTEMPTS }, settings, at).toISOString()).toBe("2026-11-02T00:00:00.000Z");
    expect(nextRunAfter({ status: "created", contentId: "c", itemCount: 8 }, settings, at).toISOString()).toBe("2026-11-02T00:00:00.000Z");
    // A run cut off by a restart ("busy") is looked at again once it counts as stale.
    expect(nextRunAfter({ status: "skipped", reason: "busy" }, settings, at).toISOString()).toBe("2026-10-26T00:31:30.000Z");
    expect(nextRunAfter({ status: "skipped", reason: "deleted" }, settings, at).toISOString()).toBe("2026-11-02T00:00:00.000Z");
    // Late on Sunday the retry would fall in the next week: wait for the slot instead.
    expect(nextRunAfter({ status: "failed", error: "x", attempts: 1 }, settings, new Date("2026-11-01T16:30:00Z")).toISOString()).toBe("2026-11-02T00:00:00.000Z");
  });

  it("polls at the earliest enabled time, never sooner than 30 seconds", () => {
    const now = new Date("2026-10-26T00:00:00Z");
    expect(nextWeeklyPollAt([], now)).toBeNull();
    expect(nextWeeklyPollAt([{ enabled: false, nextRunAt: new Date("2026-10-27T00:00:00Z") }], now)).toBeNull();
    expect(nextWeeklyPollAt([{ enabled: true, nextRunAt: new Date("2026-10-28T00:00:00Z") }, { enabled: true, nextRunAt: new Date("2026-10-27T00:00:00Z") }], now)!.toISOString()).toBe("2026-10-27T00:00:00.000Z");
    expect(nextWeeklyPollAt([{ enabled: true, nextRunAt: new Date("2026-10-25T00:00:00Z") }], now)!.toISOString()).toBe("2026-10-26T00:00:30.000Z");
  });
});

// Shows from the fixture keep the WeeklyShow shape the slides take.
const _typecheck: WeeklyShow[] = groupShows([]);
void _typecheck;
