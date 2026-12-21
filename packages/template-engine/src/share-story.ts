import { escapeEditorialText as esc } from "./editorial-designs";
import { editorialFontCss } from "./editorial-style";

/**
 * "Post baru" story (1080 × 1920) for a feed post that was just published: the post's picture on a
 * blurred copy of itself, the brand logo and a label. The returned sticker rectangle (fractions of
 * the story) is where Instagram's tappable post sticker goes, exactly over the drawn card.
 */
export interface ShareStoryInput {
  imageUrl: string;
  /** width / height of the post picture. */
  aspect: number;
  logoUrl?: string;
  label?: string;
  hint?: string;
  accent?: string;
  accentText?: string;
  fontOrigin?: string;
}

export interface StorySticker { x: number; y: number; width: number; height: number }

/**
 * The line under the card. "Ketuk untuk lihat post" only when Instagram's post sticker covers the
 * card (session accounts); a Story posted with a Meta token has no sticker, so it points to the
 * profile instead.
 */
export function shareStoryHint(opts: { tappable: boolean; username?: string | null }): string {
  if (opts.tappable) return "Ketuk untuk lihat post";
  const username = String(opts.username || "").replace(/^@+/, "").trim();
  return username ? `Lihat post lengkapnya di profil @${username}` : "Lihat post lengkapnya di profil";
}

export function shareStoryLayout(aspect: number): { card: { left: number; top: number; width: number; height: number }; sticker: StorySticker } {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? Math.min(1.91, Math.max(0.5625, aspect)) : 0.8;
  const width = Math.round(Math.min(860, 1160 * ratio));
  const height = Math.round(width / ratio);
  const centerY = 1000;
  const card = { left: Math.round((1080 - width) / 2), top: Math.round(centerY - height / 2), width, height };
  return { card, sticker: { x: 0.5, y: centerY / 1920, width: width / 1080, height: height / 1920 } };
}

export function renderShareStoryHtml(input: ShareStoryInput): string {
  const { card } = shareStoryLayout(input.aspect);
  const px = (value: number) => `${+(value / 10.8).toFixed(4)}cqw`;
  const accent = input.accent || "#F1FF32";
  const accentText = input.accentText || "#000000";
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><style>
  ${editorialFontCss(input.fontOrigin)}
  *{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}body{container-type:inline-size;font-family:Inter,Arial,sans-serif;background:#0B0B0F}
  main{position:relative;width:100%;aspect-ratio:9/16;overflow:hidden}
  .bg{position:absolute;inset:-6%;background:url("${esc(input.imageUrl)}") center/cover;filter:blur(${px(60)}) saturate(1.2) brightness(.55)}
  .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.35),rgba(0,0,0,.15) 40%,rgba(0,0,0,.5))}
  .top{position:absolute;left:0;right:0;top:${px(card.top - 210)};display:flex;flex-direction:column;align-items:center;gap:${px(28)}}
  .logo{height:${px(78)};max-width:${px(520)};object-fit:contain;filter:drop-shadow(0 ${px(4)} ${px(14)} rgba(0,0,0,.4))}
  .label{padding:${px(14)} ${px(34)};border-radius:999px;background:${accent};color:${accentText};font-weight:800;font-size:${px(40)};letter-spacing:.06em;text-transform:uppercase}
  .card{position:absolute;left:${px(card.left)};top:${px(card.top)};width:${px(card.width)};height:${px(card.height)};border-radius:${px(28)};overflow:hidden;box-shadow:0 ${px(30)} ${px(90)} rgba(0,0,0,.55)}
  .card img{width:100%;height:100%;object-fit:cover;display:block}
  .hint{position:absolute;left:0;right:0;top:${px(card.top + card.height + 56)};padding:0 ${px(80)};text-align:center;color:#fff;font-weight:600;font-size:${px(36)};line-height:1.3;opacity:.9}
  </style></head><body><main>
  <div class="bg"></div><div class="shade"></div>
  <div class="top">${input.logoUrl ? `<img class="logo" src="${esc(input.logoUrl)}" alt="">` : ""}<span class="label">${esc(input.label || "Post baru")}</span></div>
  <div class="card"><img src="${esc(input.imageUrl)}" alt=""></div>
  <div class="hint">${esc(input.hint || shareStoryHint({ tappable: true }))}</div>
  </main><script>(async()=>{try{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.complete?0:new Promise(r=>{i.onload=i.onerror=r})));}finally{document.body.dataset.layoutReady='true';}})();</script></body></html>`;
}
