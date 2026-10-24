import { describe, expect, it } from "bun:test";
import { buildTitleIdeasMessages, parseTitleIdeas, suggestTitles, titleMaterialText } from "../apps/web/src/lib/server/title-ai";

const RULES = { maxLength: 80, emphasis: true };

describe("Saran AI for Judul: three alternative titles", () => {
  it("keeps three titles, one **kata** each, never the current one or a duplicate", () => {
    const raw = 'Berikut: {"titles":["Season 2 **Frieren** Resmi Diumumkan","**Frieren** Season 2 Resmi Diumumkan","\\"**Frieren** **Kembali** Lebih Cepat\\"","Judul lama","Season 2 **frieren** resmi diumumkan","Siapkan Dirimu, **Frieren** Datang Lagi"]}';
    expect(parseTitleIdeas(raw, RULES, "Judul lama")).toEqual([
      "Season 2 **Frieren** Resmi Diumumkan",
      "**Frieren** Season 2 Resmi Diumumkan",
      "**Frieren** Kembali Lebih Cepat",
    ]);
  });

  it("drops stars when the field has no emphasis, and titles over the limit", () => {
    const raw = JSON.stringify({ titles: ["Satu **dua** tiga", "x".repeat(81), "Empat lima"] });
    expect(parseTitleIdeas(raw, { maxLength: 80, emphasis: false })).toEqual(["Satu dua tiga", "Empat lima"]);
    expect(parseTitleIdeas("maaf, tidak bisa", RULES)).toEqual([]);
  });

  it("asks from the material only, with the field's rules", () => {
    const text = titleMaterialText({ title: "Frieren", sourceText: "Season 2 diumumkan untuk Januari 2027.", brief: { summary: "Studio Madhouse kembali.", points: ["Januari 2027"] } });
    expect(text).toContain("Bahan dari artikel");
    const [, user] = buildTitleIdeasMessages(text, RULES, "Judul lama");
    expect(user.content).toContain("maksimal 80 karakter");
    expect(user.content).toContain("tepat SATU kata kunci");
    expect(user.content).toContain("Judul lama");
    expect(buildTitleIdeasMessages(text, { maxLength: 60, emphasis: false })[1].content).toContain("Jangan memakai tanda bintang");
  });

  it("says why when there is no material or no AI", async () => {
    expect((await suggestTitles({}, RULES, async () => "{}")).message).toContain("Belum ada bahan");
    expect((await suggestTitles({ title: "Frieren" }, RULES, null)).message).toContain("AI belum diatur");
    expect((await suggestTitles({ title: "Frieren" }, RULES, async () => JSON.stringify({ titles: ["A **b** c"] }))).titles).toEqual(["A **b** c"]);
  });
});
