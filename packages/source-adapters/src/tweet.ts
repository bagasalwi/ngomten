import { appTimeZone, toWallTime } from "@ngomten/shared/src/timezone";
/**
 * One post from X for the Tweet template: its author as X shows them (name, @handle, avatar,
 * badge), its text, time, counts and photos, read from the public FxTwitter API. Network access
 * is injected so the mapping can be tested with fixtures.
 */

export type TweetBadge = "" | "blue" | "gold" | "grey";

/** The slide fields the Tweet template reads (title is the tweet's text). */
export interface TweetCardFields {
  title: string;
  tweetName: string;
  tweetHandle: string;
  tweetVerified: TweetBadge;
  /** The avatar as a data URI ("" when it could not be fetched): renders never reach out to X. */
  tweetAvatar: string;
  tweetDate: string;
  tweetReplies: string;
  tweetReposts: string;
  tweetLikes: string;
  tweetViews: string;
  tweetUrl: string;
}

export interface TweetCard {
  id: string;
  fields: TweetCardFields;
  /** Full-size photo addresses in order; a video's still when the tweet has a video and no photo. */
  photos: string[];
}

export class TweetFetchError extends Error {}

const TWEET_URL = /^https?:\/\/(?:www\.|mobile\.)?(?:twitter\.com|x\.com)\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d{5,25})/i;

export function parseTweetUrl(input: string): { handle: string; id: string } | null {
  const match = TWEET_URL.exec(String(input || "").trim());
  return match ? { handle: match[1], id: match[2] } : null;
}

/** X's short counts in Indonesian: 999, 1,2 rb, 86,2 rb, 120 rb, 1,5 jt. */
export function formatTweetCount(value: unknown): string {
  const n = Number(value);
  if (value === null || value === undefined || value === "" || !Number.isFinite(n) || n < 0) return "";
  const short = (x: number, unit: string) => `${(x >= 100 ? Math.floor(x) : Math.floor(x * 10) / 10).toString().replace(".", ",")} ${unit}`;
  if (n < 1000) return String(Math.floor(n));
  if (n < 1_000_000) return short(n / 1000, "rb");
  return short(n / 1_000_000, "jt");
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
/** "05.35 · 24 Okt 2026" in the app's time zone (APP_TIMEZONE, WIB by default). */
export function formatTweetDate(seconds: number, timeZone = appTimeZone()): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "";
  const wib = new Date(toWallTime(seconds * 1000, timeZone));
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${pad(wib.getUTCHours())}.${pad(wib.getUTCMinutes())} · ${wib.getUTCDate()} ${MONTHS[wib.getUTCMonth()]} ${wib.getUTCFullYear()}`;
}

export function tweetBadge(verification: any): TweetBadge {
  if (!verification?.verified) return "";
  if (verification.type === "business") return "gold";
  if (verification.type === "government") return "grey";
  return "blue";
}

const decode = (text: string) => text.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

function fullSizePhoto(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === "pbs.twimg.com") parsed.searchParams.set("name", "orig");
    return parsed.toString();
  } catch {
    return url;
  }
}

const AVATAR_MAX_BYTES = 300_000;
async function avatarDataUri(url: string, fetcher: typeof fetch): Promise<string> {
  if (!url) return "";
  try {
    const sized = url.replace(/_(normal|bigger|mini|200x200|400x400)(\.[a-z]+)$/i, "_200x200$2");
    const response = await fetcher(sized, { headers: { "User-Agent": "Ngomten/1.0" }, signal: AbortSignal.timeout(15_000) });
    const type = (response.headers.get("content-type") || "").split(";")[0].trim();
    if (!response.ok || !["image/jpeg", "image/png", "image/webp"].includes(type)) return "";
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > AVATAR_MAX_BYTES) return "";
    return `data:${type};base64,${bytes.toString("base64")}`;
  } catch {
    return "";
  }
}

/** The tweet behind an X link, ready for the Tweet template. Throws TweetFetchError with a message for people. */
export async function fetchTweetCard(url: string, fetcher: typeof fetch = fetch): Promise<TweetCard> {
  const parsed = parseTweetUrl(url);
  if (!parsed) throw new TweetFetchError("Itu bukan link tweet. Contoh: https://x.com/akun/status/123…");
  let data: any;
  try {
    const response = await fetcher(`https://api.fxtwitter.com/${parsed.handle}/status/${parsed.id}`, { headers: { "User-Agent": "Ngomten/1.0" }, signal: AbortSignal.timeout(20_000) });
    data = await response.json().catch(() => null);
    if (response.status === 404 || data?.code === 404) throw new TweetFetchError("Tweet tidak ditemukan. Mungkin sudah dihapus.");
    if (response.status === 401 || data?.code === 401) throw new TweetFetchError("Tweet ini dari akun yang dikunci, jadi tidak bisa diambil.");
    if (!response.ok || !data?.tweet) throw new TweetFetchError("X sedang tidak bisa dibaca. Coba lagi sebentar lagi.");
  } catch (error) {
    if (error instanceof TweetFetchError) throw error;
    throw new TweetFetchError("X sedang tidak bisa dihubungi. Coba lagi sebentar lagi.");
  }
  const tweet = data.tweet;
  const author = tweet.author || {};
  const handle = String(author.screen_name || parsed.handle);
  const photos: string[] = (tweet.media?.photos || []).map((photo: any) => photo?.url).filter((photoUrl: unknown): photoUrl is string => typeof photoUrl === "string").map(fullSizePhoto);
  if (!photos.length) {
    const still = (tweet.media?.videos || []).map((video: any) => video?.thumbnail_url).find((thumb: unknown) => typeof thumb === "string");
    if (still) photos.push(fullSizePhoto(still));
  }
  return {
    id: String(tweet.id || parsed.id),
    photos,
    fields: {
      title: decode(String(tweet.text || "")).trim(),
      tweetName: String(author.name || handle),
      tweetHandle: handle,
      tweetVerified: tweetBadge(author.verification),
      tweetAvatar: await avatarDataUri(String(author.avatar_url || ""), fetcher),
      tweetDate: formatTweetDate(Number(tweet.created_timestamp)),
      tweetReplies: formatTweetCount(tweet.replies),
      tweetReposts: formatTweetCount(tweet.retweets ?? tweet.reposts),
      tweetLikes: formatTweetCount(tweet.likes),
      tweetViews: formatTweetCount(tweet.views),
      tweetUrl: `https://x.com/${handle}/status/${String(tweet.id || parsed.id)}`,
    },
  };
}
