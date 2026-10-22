/**
 * The publisher's name from an article URL, for the "Sumber" credit: the site's name without
 * "www." or ".com" ("https://variety.com/2026/…" → "Variety", "inet.detik.com" → "Detik").
 * Known sites keep their own spelling (PC Gamer, VGC, Honey's Anime); others are the domain's
 * name with a capital (three letters or fewer in capitals: IGN, BBC).
 */
const BY_HOST: Record<string, string> = {
  "trends.google.com": "Google Trends", "news.google.com": "Google News", "news.xbox.com": "Xbox Wire", "blog.playstation.com": "PlayStation Blog",
};
const BY_NAME: Record<string, string> = {
  animecorner: "Anime Corner", pushsquare: "Push Square", honeysanime: "Honey's Anime", nintendolife: "Nintendo Life", gamespot: "GameSpot",
  animeuknews: "Anime UK News", jagatplay: "Jagat Play", videogameschronicle: "VGC", playstation: "PlayStation", animenewsindia: "Anime News India",
  pcgamer: "PC Gamer", animenewsnetwork: "Anime News Network", myanimelist: "MyAnimeList", cnnindonesia: "CNN Indonesia", theverge: "The Verge",
  hollywoodreporter: "The Hollywood Reporter", screenrant: "Screen Rant", gamerant: "Game Rant", eurogamer: "Eurogamer", rockpapershotgun: "Rock Paper Shotgun",
  youtube: "YouTube", tiktok: "TikTok", crunchyroll: "Crunchyroll", liputan6: "Liputan6", idntimes: "IDN Times", kompas: "Kompas", tempo: "Tempo",
};
/** Second-level suffixes (bbc.co.uk, detik.co.id) so the name is the label before them. */
const SECOND_LEVEL = /^(co|com|net|org|ac|go|or|web|my|sch|gov|edu|ne)$/;

export function siteNameFromUrl(value: unknown): string {
  let host: string;
  try { host = new URL(String(value || "")).hostname.toLowerCase(); } catch { return ""; }
  host = host.replace(/^(www\d?|m|amp|mobile)\./, "");
  if (!host || /^\d+(\.\d+){3}$/.test(host)) return "";
  if (BY_HOST[host]) return BY_HOST[host];
  const labels = host.split(".");
  const suffix = labels.length > 2 && SECOND_LEVEL.test(labels[labels.length - 2]) && labels[labels.length - 1].length === 2 ? 2 : 1;
  const name = labels[labels.length - 1 - suffix] || labels[0];
  if (BY_NAME[name]) return BY_NAME[name];
  return name.length <= 3 ? name.toUpperCase() : name.charAt(0).toUpperCase() + name.slice(1);
}
