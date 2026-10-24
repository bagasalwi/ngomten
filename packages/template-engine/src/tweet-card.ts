import { editorialFooterHtml } from "./editorial-footer";
import { MOKULTUR_WHITE_IMAGES } from "./classic-white";
import { escapeEditorialText as esc } from "./editorial-designs";
import { editorialHighlightScript, editorialFontCss, EDITORIAL_FONT_OPTIONS, resolveEditorialStyles } from "./editorial-style";
import { EMPTY_BRAND, brandLogos, type WorkspaceBrand } from "./brand";
import { imageSlotAddRow, imageSlotHead, slideSlotAddButton, slideSlotAttrs, type SlideSlots } from "./image-slots";
import type { TemplateDefinition } from "./index";

export const TWEET_CARD_ID = "tmpl_mokultur_tweet_card";

/** The slide fields a tweet fills ("Ambil tweet" and links from X); `title` is the tweet's text. */
export const TWEET_CARD_FIELDS = ["tweetName", "tweetHandle", "tweetVerified", "tweetAvatar", "tweetDate", "tweetReplies", "tweetReposts", "tweetLikes", "tweetViews", "tweetUrl"] as const;
export type TweetVerified = "" | "blue" | "gold" | "grey";
export type TweetTheme = "light" | "dim" | "dark";

const EMPTY_TWEET = Object.fromEntries(TWEET_CARD_FIELDS.map((key) => [key, ""])) as Record<(typeof TWEET_CARD_FIELDS)[number], string>;

export const MOKULTUR_TWEET_CARD: TemplateDefinition = {
  ...MOKULTUR_WHITE_IMAGES,
  id: TWEET_CARD_ID,
  slug: "mokultur-tweet-card",
  name: "Tweet",
  slideTypes: {
    cover: {
      type: "cover",
      name: "Tweet",
      description: "A post from X as its card: the author's name, handle, avatar and badge, the text, a photo and the counts.",
      defaultContent: { title: "", image: "", ...EMPTY_TWEET },
      fields: [
        { key: "tweetUrl", label: "Link tweet", type: "text" },
        { key: "title", label: "Teks tweet", type: "textarea", required: true },
        { key: "tweetName", label: "Nama akun", type: "text" },
        { key: "tweetHandle", label: "Username", type: "text" },
        { key: "image", label: "Foto", type: "asset" },
      ],
    },
  },
};

/** X's colours per display theme (Default, Dim, Lights out). */
export const TWEET_THEMES: Record<TweetTheme, { card: string; text: string; muted: string; line: string; label: string }> = {
  light: { card: "#FFFFFF", text: "#0F1419", muted: "#536471", line: "#EFF3F4", label: "Terang" },
  dim: { card: "#15202B", text: "#F7F9F9", muted: "#8B98A5", line: "#38444D", label: "Redup" },
  dark: { card: "#000000", text: "#E7E9EA", muted: "#71767B", line: "#2F3336", label: "Gelap" },
};
export const TWEET_BADGE_COLORS: Record<Exclude<TweetVerified, "">, string> = { blue: "#1D9BF0", gold: "#E2B719", grey: "#829AAB" };
const LINK = "#1D9BF0";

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

const BADGE_PATH = "M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91c-1.31.67-2.2 1.91-2.2 3.34s.89 2.67 2.2 3.34c-.46 1.39-.21 2.9.8 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34zm-11.71 4.2L6.8 12.46l1.41-1.42 2.26 2.26 4.8-5.23 1.47 1.36-6.2 6.77z";
const X_LOGO_PATH = "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z";
const ICONS = {
  reply: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  repost: '<path d="m2 9 3-3 3 3"/><path d="M13 18H7a2 2 0 0 1-2-2V6"/><path d="m22 15-3 3-3-3"/><path d="M11 6h6a2 2 0 0 1 2 2v10"/>',
  like: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
  share: '<path d="M12 3v13"/><path d="m7 8 5-5 5 5"/><path d="M20 16v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4"/>',
};
const icon = (name: keyof typeof ICONS) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

/** A dark canvas gets a light footer and the other way round. */
function isDark(hex: string): boolean {
  const value = /^#([0-9a-f]{6})$/i.exec(hex)?.[1];
  if (!value) return true;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.55;
}

export interface TweetCardInput {
  text?: string;
  content: Record<string, any>;
  imageUrl?: string;
  cropX?: number; cropY?: number;
  logoUrl?: string; logoAltUrl?: string; footerUrl?: string;
  brand?: WorkspaceBrand;
  style?: Record<string, any>;
  fontOrigin?: string;
  imageSlots?: boolean;
  slideId?: string;
}

/**
 * A post from X as its card, the way X draws it: avatar, name with the account's badge, @handle and
 * the X mark, the text, a photo, the time and views, and the reply/repost/like counts. The card
 * sits on the page colour with the brand logos above and the footer below; 4:5. Long texts first
 * take height from the photo, then the text shrinks (autoFit).
 */
export function renderTweetCardHtml(input: TweetCardInput): string {
  const raw = input.style || {};
  const style = resolveEditorialStyles(raw, "tweet-card");
  const theme = TWEET_THEMES[tweetThemeOf(raw.tweetTheme)];
  const stats = raw.tweetStats !== false;
  const c = input.content || {};
  const font = EDITORIAL_FONT_OPTIONS.find((option) => option.id === style.headline.fontFamily)?.value || EDITORIAL_FONT_OPTIONS[0].value;
  const crop = (value?: number) => (Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 50);
  const bg = style.backgroundColor || "#0F1419";
  const slots: SlideSlots = { on: input.imageSlots === true, slideId: input.slideId };

  const brandImages = brandLogos({ brand: input.brand || EMPTY_BRAND, primaryLogo: input.logoUrl || "", secondaryLogo: input.logoAltUrl || "", socialFooter: "" }, style.logoVariant)
    .map((logo) => `<img class="brand" src="${esc(logo.src)}" alt="${esc(logo.alt)}">`).join("");
  const logos = style.logoVisible && brandImages ? `<header class="top"><div class="logos">${brandImages}</div></header>` : "";
  const footer = editorialFooterHtml(style, { brand: input.brand, footerUrl: input.footerUrl, logoUrl: input.logoUrl, slots }, 3.2, isDark(bg) ? "#FFFFFF" : "#0F1419");
  const justify = style.logoPosition === "right" ? "flex-end" : style.logoPosition === "left" ? "flex-start" : "center";

  const name = String(c.tweetName || "").trim() || "Nama akun";
  const handle = String(c.tweetHandle || "").trim().replace(/^@/, "") || "username";
  const verified = tweetVerifiedOf(c.tweetVerified);
  const avatar = safeTweetAvatar(c.tweetAvatar);
  // Business accounts (gold badge) have square avatars on X.
  const avatarShape = verified === "gold" ? "border-radius:18%" : "border-radius:50%";
  const avatarHtml = avatar
    ? `<img class="avatar" src="${avatar}" alt="" style="${avatarShape}">`
    : `<span class="avatar initial" style="${avatarShape}" aria-hidden="true">${esc(name.slice(0, 1).toUpperCase())}</span>`;
  const badge = verified ? `<svg class="badge" viewBox="0 0 24 24" aria-label="Akun terverifikasi"><path fill="${TWEET_BADGE_COLORS[verified]}" d="${BADGE_PATH}"/></svg>` : "";
  const date = String(c.tweetDate || "").trim();
  const views = String(c.tweetViews || "").trim();
  const meta = [date ? esc(date) : "", views ? `<b>${esc(views)}</b> Tayangan` : ""].filter(Boolean).join(" · ");
  const count = (name: "reply" | "repost" | "like", value: unknown) => `<span class="stat">${icon(name)}<span>${esc(String(value || "").trim())}</span></span>`;
  const statRow = stats ? `<div class="stats">${count("reply", c.tweetReplies)}${count("repost", c.tweetReposts)}${count("like", c.tweetLikes)}<span class="stat">${icon("bookmark")}</span><span class="stat">${icon("share")}</span></div>` : "";
  const photo = input.imageUrl
    ? `<div class="media"${slideSlotAttrs(slots, "image", "Foto tweet", false)}><img src="${esc(input.imageUrl)}" alt="Foto di tweet" style="object-position:${crop(input.cropX)}% ${crop(input.cropY)}%"></div>`
    : imageSlotAddRow(slideSlotAddButton(slots, "image", "Tambah foto"), "position:relative;margin-top:2.6cqw");
  const text = String(input.text ?? "").trim();
  const textHtml = text ? formatTweetText(text) : slots.on ? '<span class="hint">Tempel link tweet lalu pilih Ambil tweet.</span>' : "";

  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${editorialFontCss(input.fontOrigin)}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:Inter,Arial,sans-serif}
  main{position:relative;width:100%;aspect-ratio:4/5;background:${bg};overflow:hidden;display:flex;flex-direction:column}
  .top{flex:none;display:flex;justify-content:${justify};padding:5cqw 6cqw 0}
  .logos{display:flex;align-items:center;gap:${2.6 * style.logoScale}cqw}
  .brand{height:${4.8 * style.logoScale}cqw;max-width:${25 * style.logoScale}cqw;object-fit:contain;flex:none}
  .stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center;padding:${logos ? 4 : 6}cqw 6cqw ${footer ? 3 : 6}cqw}
  .card{width:100%;max-height:100%;display:flex;flex-direction:column;background:${theme.card};color:${theme.text};border:.2cqw solid ${theme.line};border-radius:3cqw;padding:4.4cqw 4.8cqw 3.2cqw;box-shadow:0 1.4cqw 4.4cqw rgba(0,0,0,.28);overflow:hidden}
  .head{flex:none;display:flex;align-items:center;gap:2.4cqw}
  .avatar{flex:none;width:10.4cqw;height:10.4cqw;object-fit:cover;background:${theme.line}}
  .initial{display:grid;place-items:center;background:${LINK};color:#fff;font-weight:700;font-size:4.6cqw}
  .who{flex:1;min-width:0;display:grid;gap:.5cqw}
  .name{display:flex;align-items:center;gap:.9cqw;min-width:0;font-weight:700;font-size:3.7cqw;line-height:1.15}
  .name span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .badge{flex:none;width:3.7cqw;height:3.7cqw}
  .handle{color:${theme.muted};font-size:3.3cqw;line-height:1.15;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .x{flex:none;width:4.4cqw;height:4.4cqw;align-self:flex-start;fill:${theme.text}}
  .text{flex:none;margin:3.4cqw 0 0;font-family:${font};font-size:${(style.headline.fontSize || 46) / 10.8}cqw;font-weight:${style.headline.fontWeight};line-height:${style.headline.lineHeight};letter-spacing:${style.headline.letterSpacing / 10.8}cqw;text-align:${style.headline.textAlign};overflow-wrap:anywhere;text-wrap:pretty}
  .text strong{font-weight:700}.link{color:${LINK}}.hint{color:${theme.muted}}
  .media{position:relative;flex:none;height:54cqw;margin-top:3cqw;border:.2cqw solid ${theme.line};border-radius:2.6cqw;overflow:hidden;background:${theme.line}}
  .media img{display:block;width:100%;height:100%;object-fit:${style.mediaFit}}
  .meta{flex:none;margin-top:3cqw;color:${theme.muted};font-size:3.1cqw;line-height:1.3}.meta b{color:${theme.text};font-weight:700}
  .stats{flex:none;display:flex;justify-content:space-between;align-items:center;margin-top:2.8cqw;padding-top:2.6cqw;border-top:.2cqw solid ${theme.line};color:${theme.muted};font-size:3cqw}
  .stat{display:inline-flex;align-items:center;gap:1.1cqw}.stat svg{width:4cqw;height:4cqw}
  .foot{flex:none;display:flex;align-items:center;min-height:9cqw;padding:0 6cqw 3.4cqw}.foot>*{flex:1}${isDark(bg) && style.footerType === "official-socials" ? ".foot img{filter:brightness(0) invert(1)}" : ""}
  </style>${imageSlotHead(slots.on)}</head><body><main data-design="tweet-card">
  ${logos}
  <div class="stage"><article class="card">
  <div class="head">${avatarHtml}<div class="who"><div class="name"><span>${esc(name)}</span>${badge}</div><div class="handle">@${esc(handle)}</div></div><svg class="x" viewBox="0 0 24 24" aria-label="X"><path d="${X_LOGO_PATH}"/></svg></div>
  <p class="text">${textHtml}</p>
  ${photo}
  ${meta ? `<div class="meta">${meta}</div>` : ""}
  ${statRow}
  </article></div>
  ${footer ? `<footer class="foot">${footer}</footer>` : ""}
  </main><script>(async()=>{try{await document.fonts.ready;const card=document.querySelector('.card'),text=document.querySelector('.text'),media=document.querySelector('.media');const scale=document.querySelector('main').clientWidth/1080;const over=()=>card.scrollHeight>card.clientHeight+1;if(media){let h=media.clientHeight;const min=300*scale;while(over()&&h>min){h=Math.max(min,h-8*scale);media.style.height=h+'px';}}if(${style.headline.autoFit}&&text){let size=parseFloat(getComputedStyle(text).fontSize);const min=26*scale;while(over()&&size>min){size=Math.max(min,size-1);text.style.fontSize=size+'px';}}}finally{document.body.dataset.layoutReady='true';}})();</script>${editorialHighlightScript(style)}</body></html>`;
}
