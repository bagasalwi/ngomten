import { describe, expect, it } from "bun:test";
import { findDraftTopics, topicTokens, type TopicDraft } from "../packages/content-engine/src/source-drafts-topics";

const NOW = new Date(Date.UTC(2026, 9, 24, 3));
let n = 0;
const draft = (monitorId: string, title: string, hoursAgo = 2, extra: Partial<TopicDraft> = {}): TopicDraft => ({
  id: `smi_test_${String(++n).padStart(4, "0")}`, monitorId, source: monitorId.toUpperCase(), title, url: `https://${monitorId}.example/${n}`,
  at: new Date(NOW.getTime() - hoursAgo * 3_600_000), status: "inbox", duplicateOf: null, ...extra,
});

describe("Draft sumber: Topik ramai", () => {
  it("joins different headlines on one subject from three sources and names it", () => {
    const drafts = [
      draft("pcgamer", "EA is closing BioWare and cancelling the next Mass Effect", 20),
      draft("kotaku", "The Leaked Mass Effect 5 Trailer Is Absolutely Heartbreaking", 6),
      draft("ign", "Mass Effect TV Show Still Going Ahead After EA Closes BioWare", 3),
      draft("vgc", "RIP BioWare: EA has shut down the Mass Effect studio", 1),
      draft("ign", "Shigeru Miyamoto receives Japan's culture award", 4),
    ];
    const [topic, ...rest] = findDraftTopics(drafts, { now: NOW });
    expect(rest).toEqual([]);
    expect(topic.label).toBe("Mass Effect · BioWare");
    expect(topic.sources).toBe(4);
    expect(topic.articles).toBe(4);
    expect(topic.drafts[0].title).toContain("RIP BioWare");
  });

  it("needs three sources within 48 hours and a draft still in Baru", () => {
    const twoSources = [draft("a", "Capcom data breach hits 11 million Capcom ID accounts"), draft("b", "Capcom confirms a data breach of Capcom ID accounts")];
    expect(findDraftTopics(twoSources, { now: NOW })).toEqual([]);
    const old = [...twoSources, draft("c", "Capcom ID accounts data breach: what to do", 60)];
    expect(findDraftTopics(old, { now: NOW })).toEqual([]);
    const done = [...twoSources, draft("c", "Capcom ID accounts data breach: what to do")].map((item) => ({ ...item, status: "dismissed" }));
    expect(findDraftTopics(done, { now: NOW })).toEqual([]);
  });

  it("the dashboard's Topik hari ini: two sources within 24 hours, at most five", () => {
    const today = { windowMs: 24 * 3_600_000, minSources: 2, limit: 5 };
    const twoSources = [draft("a", "Capcom data breach hits 11 million Capcom ID accounts"), draft("b", "Capcom confirms a data breach of Capcom ID accounts")];
    expect(findDraftTopics(twoSources, { now: NOW, ...today }).map((topic) => topic.sources)).toEqual([2]);
    const yesterday = [draft("a", "Capcom data breach hits 11 million Capcom ID accounts", 30), draft("b", "Capcom confirms a data breach of Capcom ID accounts", 28)];
    expect(findDraftTopics(yesterday, { now: NOW, ...today })).toEqual([]);
  });

  it("does not join headlines on everyday words, and words usual in the feeds count half", () => {
    const drafts = [
      draft("a", "Cult of the Lamb Switch 2 Edition now available"),
      draft("b", "Tomb Raider Definitive Edition now available on Switch 2"),
      draft("c", "Dispatch Deluxe Edition now available"),
    ];
    expect(findDraftTopics(drafts, { now: NOW })).toEqual([]);
    // "Pokémon" is in every day's headlines: sharing it and one other usual word is not a topic.
    const usual = Array.from({ length: 20 }, (_, index) => draft("z", `Pokémon Legends news roundup ${index}`, 60 + index * 12));
    const pokemon = [draft("a", "Pokémon Legends patch notes"), draft("b", "New Pokémon Legends DLC"), draft("c", "Pokémon Legends sales")];
    expect(findDraftTopics([...usual, ...pokemon], { now: NOW })).toEqual([]);
  });

  it("starts Bedah from the story most sources carry, kept with its other sites", () => {
    const lead = draft("a", "Valve developer mentions Half-Life 3 codename HLX on stage", 5);
    const drafts = [
      draft("b", "Why people think Valve just confirmed Half-Life 3", 1),
      lead,
      draft("c", "Valve dev says HLX on stage, Half-Life 3 fans freak out", 4, { duplicateOf: lead.id }),
      draft("d", "Developer Valve keceplosan sebut HLX, fans Half-Life langsung copium", 3),
    ];
    const [topic] = findDraftTopics(drafts, { now: NOW });
    expect(topic.leadId).toBe(lead.id);
    expect(topic.label).toContain("Half-Life");
    expect(topic.sources).toBe(4);
  });

  it("names a subject as headlines write it", () => {
    const drafts = [
      draft("a", "Call of Duty: Modern Warfare 4 multiplayer unlocked early"),
      draft("b", "Call of Duty: Modern Warfare 4's first DLC is out now"),
      draft("c", "Review: Call of Duty Modern Warfare 4 (Switch 2)"),
      draft("d", "Report: Arkane Studios has until November 13 to find a buyer"),
      draft("e", "Arkane has until November to find a buyer or face closure"),
      draft("f", "Arkane Lyon Could Be Shut Down As Deadline To Find A Buyer Looms"),
    ];
    expect(findDraftTopics(drafts, { now: NOW }).map((topic) => topic.label).sort()).toEqual(["Arkane", "Call of Duty Modern Warfare"]);
    expect([...topicTokens("Half-Life 3’s codename")]).toEqual(expect.arrayContaining(["half", "life", "codename"]));
  });
});
