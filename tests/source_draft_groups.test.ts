import { describe, expect, it } from "bun:test";
import { draftTokens, groupDrafts, sameStory } from "../packages/content-engine/src/source-drafts-group";

const at = (hours: number) => new Date(Date.UTC(2026, 9, 22, 0) + hours * 3_600_000);

describe("Draft sumber: the same story from several sites", () => {
  it("compares distinctive words only", () => {
    expect([...draftTokens("EA Shutting Down RPG Dev BioWare, Next Mass Effect Game Cancelled")]).toEqual(expect.arrayContaining(["bioware", "mass", "effect", "cancelled"]));
    expect(draftTokens("New Trailer Revealed for Switch 2 in October")).toEqual(new Set());
    expect(draftTokens("Rockstar&#8217;s GTA &amp; more").has("rockstar")).toBe(true);
  });

  it("groups real headlines of one story across languages, not mere look-alikes", () => {
    const tokens = (title: string) => draftTokens(title);
    expect(sameStory(tokens("EA is closing BioWare and cancelling the next Mass Effect"), tokens("EA Shutting Down RPG Dev BioWare, Next Mass Effect Game Cancelled"))).toBe(true);
    expect(sameStory(tokens("Star Wars Battlefront 3 in Dev at DICE and Respawn, Multiple Sources Say"), tokens("Star Wars Battlefront 3 Dikabarkan Digarap DICE & Respawn, Bungie Tersingkir?"))).toBe(true);
    expect(sameStory(tokens("MURCIÉLAGO Anime Reveals New Visual, Trailer, Main Cast"), tokens("Just Like Mona Lisa Anime Reveals Main Visual, Trailer, Additional Cast"))).toBe(false);
    expect(sameStory(tokens("Cosplay Trackside Returns to Santa Anita Park on October 24 & 25"), tokens("CosMeet 2026 Returns to Okada This October 24-25"))).toBe(false);
  });

  it("the oldest draft leads its story; stories more than 48 hours apart stay apart", () => {
    const groups = groupDrafts([
      { id: "b", title: "EA Shutting Down RPG Dev BioWare, Next Mass Effect Game Cancelled", at: at(2), duplicateOf: null },
      { id: "a", title: "EA is closing BioWare and cancelling the next Mass Effect", at: at(1), duplicateOf: null },
      { id: "c", title: "Capcom data breach affects 11 million Capcom ID accounts", at: at(3), duplicateOf: null },
      { id: "d", title: "EA closes BioWare, cancels next Mass Effect, report says", at: at(60), duplicateOf: null },
    ]);
    expect(groups.get("a")).toBeNull();
    expect(groups.get("b")).toBe("a");
    expect(groups.get("c")).toBeNull();
    expect(groups.get("d")).toBeNull();
  });
});
