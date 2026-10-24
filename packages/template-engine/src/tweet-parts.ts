/**
 * What the Tweet image template and the Reels Card's tweet style share: X's theme colours, badge
 * colours, the badge, X mark and action icons, and the tweet text formatter. No imports, so
 * reels-card.ts can use it without an import cycle.
 */
export type TweetVerified = "" | "blue" | "gold" | "grey";
export type TweetTheme = "light" | "dim" | "dark";

const esc = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** X's colours per display theme (Default, Dim, Lights out). */
export const TWEET_THEMES: Record<TweetTheme, { card: string; text: string; muted: string; line: string; label: string }> = {
  light: { card: "#FFFFFF", text: "#0F1419", muted: "#536471", line: "#EFF3F4", label: "Terang" },
  dim: { card: "#15202B", text: "#F7F9F9", muted: "#8B98A5", line: "#38444D", label: "Redup" },
  dark: { card: "#000000", text: "#E7E9EA", muted: "#71767B", line: "#2F3336", label: "Gelap" },
};
export const TWEET_BADGE_COLORS: Record<Exclude<TweetVerified, "">, string> = { blue: "#1D9BF0", gold: "#E2B719", grey: "#829AAB" };
export const LINK = "#1D9BF0";

export const tweetThemeOf = (value: unknown): TweetTheme => (value === "dim" || value === "dark" ? value : "light");
export const tweetVerifiedOf = (value: unknown): TweetVerified => (value === "blue" || value === "gold" || value === "grey" ? value : "");
/** Avatars travel inside the slide (a fetched picture as a data URI), never as an outside address. */
export const safeTweetAvatar = (value: unknown): string => (typeof value === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value) ? value : "");

/**
 * The tweet's text as X shows it: line breaks kept, @mentions, #hashtags and links in blue, links
 * without their scheme and shortened. **bold** works as in the other designs.
 */
export function formatTweetText(value: unknown): string {
  return esc(value)
    .replace(/https?:\/\/[^\s<]+/g, (url) => {
      const shown = url.replace(/^https?:\/\/(www\.)?/, "");
      return `<span class="link">${shown.length > 28 ? `${shown.slice(0, 27)}…` : shown}</span>`;
    })
    .replace(/(^|[\s(>])([@#][\p{L}\p{N}_]+)/gu, '$1<span class="link">$2</span>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\r?\n/g, "<br>");
}

export const BADGE_PATH = "M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34zm-11.71 4.2L6.8 12.46l1.41-1.42 2.26 2.26 4.8-5.23 1.47 1.36-6.2 6.77z";
export const X_LOGO_PATH = "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z";
const ICONS = {
  reply: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  repost: '<path d="m2 9 3-3 3 3"/><path d="M13 18H7a2 2 0 0 1-2-2V6"/><path d="m22 15-3 3-3-3"/><path d="M11 6h6a2 2 0 0 1 2 2v10"/>',
  like: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  share: '<path d="M12 3v13"/><path d="m7 8 5-5 5 5"/><path d="M20 16v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4"/>',
};
export const tweetIcon = (name: keyof typeof ICONS) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

