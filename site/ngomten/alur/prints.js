// Everything printed on the cards: canvas textures in the page's own fonts, one set per language
// and theme. Sizes are in points, 100 points to one unit of the scene.
import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from "three";

const SANS = '"Inter", system-ui, sans-serif';
const SERIF = '"Newsreader", Georgia, serif';
export const FONTS = ['400 16px "Inter"', '500 16px "Inter"', '600 16px "Inter"', '700 16px "Inter"', '500 16px "Newsreader"', '700 16px "Newsreader"'];

export const palette = (dark) => ({
  paper: "#FFFFFF", warm: "#FFFBF3", cream: "#FFF6E5", line: "#EADFCB", ink: "#1A1A1A", muted: "#5E554A", faint: "#7A6E5E",
  yellow: "#FFC53D", orange: "#FF7A45", rust: "#B8431A", green: "#1E7A44",
  front: dark ? "#FFF6E5" : "#1A1A1A", frontText: dark ? "#1A1A1A" : "#FFF6E5",
  phone: dark ? "#3A342C" : "#1A1A1A",
  screen: dark ? "#1A1917" : "#FFFFFF", screenText: dark ? "#FFF6E5" : "#1A1A1A", screenMuted: dark ? "#9A8F7F" : "#7A6E5E", screenLine: dark ? "#2F2B26" : "#EEE6D8",
  shadow: dark ? "#000000" : "#3C2808", dots: dark ? "#34302A" : "#E3D5BB",
});

export const WORDS = {
  id: {
    paste: "Tempel link di sini", link: "x.com/…/status/2140", go: "Mulai", photo: "foto-seduh.jpg",
    noteHead: "Catatan", note: ["Takaran 1 : 16,", "tuang tiga kali,", "jangan buru-buru."],
    feed: "Sumber otomatis", stories: ["Kopi rumahan makin ramai", "Biji lokal naik kelas", "Alat seduh buat pemula"],
    caption: "Caption", voice: "Gaya brand kamu",
    title: ["Kopi pour-over,", "cukup tiga menit"],
    body: ["Airnya 92–96 °C, takarannya", "1 gram kopi, 16 gram air.", "Tuang tiga kali, beri jeda,", "lalu tunggu tetes terakhir."],
    marks: [[0, "92–96 °C"], [1, "1 gram kopi, 16 gram air"]],
    ask: "Tim manual brew atau mesin?", tags: "#kopi  #pourover", fact: "Ada sumbernya",
    badge: "GAYA HIDUP", headline: ["Kopi pour-over, cukup", "tiga menit"], source: "Sumber: X / @akun",
    layers: { title: "Kartu judul", logo: "Logo", video: "Video" }, rows: ["Kartu", "Logo", "Video", "Musik"],
    render: "Render", ready: "3 desain siap",
    cover: ["Tiga tuangan,", "satu cangkir"], quote: ["Tiga menit", "yang bikin", "pagi tenang."],
    at: "19.00", live: "Tayang", handle: "brandkamu", post: ["Kopi pour-over, cukup", "tiga menit."], now: "Baru saja", like: ["Suka", "Komentar", "Bagikan"],
  },
  en: {
    paste: "Paste a link here", link: "x.com/…/status/2140", go: "Start", photo: "brew-photo.jpg",
    noteHead: "Note", note: ["Ratio 1 : 16,", "pour three times,", "take it slow."],
    feed: "News sources", stories: ["Home brewing keeps growing", "Local beans step up", "Brew gear for beginners"],
    caption: "Caption", voice: "Your brand voice",
    title: ["Pour-over coffee", "in three minutes"],
    body: ["Water at 92–96 °C, and", "1 g of coffee to 16 g of water.", "Pour three times, let it rest,", "then wait for the last drop."],
    marks: [[0, "92–96 °C"], [1, "1 g of coffee to 16 g of water"]],
    ask: "Hand brew or machine?", tags: "#coffee  #pourover", fact: "Source found",
    badge: "LIFESTYLE", headline: ["Pour-over coffee in", "three minutes"], source: "Source: X / @handle",
    layers: { title: "Title card", logo: "Logo", video: "Video" }, rows: ["Card", "Logo", "Video", "Music"],
    render: "Render", ready: "3 designs ready",
    cover: ["Three pours,", "one good cup"], quote: ["Three minutes", "for a calmer", "morning."],
    at: "19:00", live: "Live", handle: "yourbrand", post: ["Pour-over coffee in", "three minutes."], now: "Just now", like: ["Like", "Comment", "Share"],
  },
};

// Outlines on a 24 grid: Tabler Icons (MIT), the set the app's platform marks come from.
export const GLYPHS = {
  tiktok: { d: "M21 7.917v4.034a9.948 9.948 0 0 1 -5 -1.951v4.5a6.5 6.5 0 1 1 -8 -6.326v4.326a2.5 2.5 0 1 0 4 2v-11.5h4.083a6.005 6.005 0 0 0 4.917 4.917z" },
  instagram: { d: "M3 7a4 4 0 0 1 4 -4h10a4 4 0 0 1 4 4v10a4 4 0 0 1 -4 4h-10a4 4 0 0 1 -4 -4zM8.5 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 0 0 -7 0M17 7v.01" },
  facebook: { d: "M7 10v4h3v7h4v-7h3l1 -4h-4v-2a1 1 0 0 1 1 -1h3v-4h-3a5 5 0 0 0 -5 5v2h-3z" },
  link: { d: "M9 15l6 -6M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463" },
  feed: { d: "M5 18.5a.5 .5 0 1 0 1 0a.5 .5 0 0 0 -1 0M4 4a16 16 0 0 1 16 16M4 11a9 9 0 0 1 9 9" },
  clock: { d: "M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M12 7v5l3 2" },
  check: { d: "M5 12l5 5l10 -10" },
  heart: { d: "M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572" },
  bubble: { d: "M3 20l1.3 -3.9a9 8 0 1 1 3.4 2.9z" },
  send: { d: "M10 14l11 -11M21 3l-6.5 18a.55 .55 0 0 1 -1 0l-3.5 -7l-7 -3.5a.55 .55 0 0 1 0 -1l18 -6.5" },
  save: { d: "M18 7v14l-6 -4l-6 4v-14a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4z" },
  share: { d: "M13 4v4c-6.575 1.028 -9.02 6.788 -10 12c-.037 .206 5.384 -5.962 10 -6v4l8 -7l-8 -7" },
};

/** Inter's small sizes are cut for long texts; on a card they need a little less air. */
function font(ctx, weight, size, family = SANS) {
  ctx.font = `${weight} ${size}px ${family}`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = family === SANS && size < 22 ? `${(-0.014 * size).toFixed(2)}px` : "0px";
}
/** The largest size, up to `size`, at which every text is no wider than `room`. */
function fit(ctx, texts, weight, size, room, family = SANS) {
  font(ctx, weight, size, family);
  const widest = Math.max(...texts.map((text) => ctx.measureText(text).width));
  const fitting = widest > room ? (size * room) / widest : size;
  font(ctx, weight, fitting, family);
  return fitting;
}
function outline(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function plate(ctx, x, y, w, h, r, fill) { ctx.fillStyle = fill; outline(ctx, x, y, w, h, r); ctx.fill(); }
function glyph(ctx, name, x, y, size, colour, { width = 2, fill = false } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 24, size / 24);
  const path = new Path2D(GLYPHS[name].d);
  ctx.lineWidth = width;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.strokeStyle = ctx.fillStyle = colour;
  if (fill) ctx.fill(path);
  ctx.stroke(path);
  ctx.restore();
}
function words(ctx, text, x, y, colour) { ctx.fillStyle = colour; ctx.fillText(text, x, y); }

/** One canvas texture: `draw(ctx, w, h, look)` paints it, `paint(look)` again for a new language or theme. */
export class Sheet {
  constructor(w, h, draw, density = 2) {
    Object.assign(this, { w, h, draw });
    this.canvas = document.createElement("canvas");
    this.canvas.width = Math.round(w * density);
    this.canvas.height = Math.round(h * density);
    this.density = density;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.anisotropy = 8;
  }

  paint(look) {
    const ctx = this.canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.scale(this.density, this.density);
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    this.draw(ctx, this.w, this.h, look);
    this.texture.needsUpdate = true;
    return this;
  }
}

// ── What is on the desk ──────────────────────────────────────────────────────────────────────

export const LINK = { w: 500, h: 86, text: [92, 270] };
export const drawings = {
  bar: [LINK.w, LINK.h, (ctx, w, h, { C }) => {
    plate(ctx, 0, 0, w, h, 0, C.paper);
    plate(ctx, 15, 15, 56, 56, 28, C.orange);
    glyph(ctx, "link", 28, 28, 30, C.ink, { width: 2.3 });
  }],
  // Placeholder on the upper half, the typed address on the lower half.
  address: [LINK.text[1], 72, (ctx, w, h, { C, T }) => {
    font(ctx, 400, 23);
    words(ctx, T.paste, 0, 26, C.faint);
    font(ctx, 500, 23);
    words(ctx, T.link, 0, 62, C.ink);
  }],
  go: [104, 58, (ctx, w, h, { C, T }) => {
    plate(ctx, 0, 0, w, h, 0, C.ink);
    font(ctx, 600, 20);
    ctx.textAlign = "center";
    words(ctx, T.go, w / 2, 36, C.cream);
  }],
  play: [64, 64, (ctx, w, h, { C }) => {
    plate(ctx, 0, 0, w, h, 0, C.orange);
    ctx.fillStyle = ctx.strokeStyle = C.ink;
    ctx.lineWidth = 3;
    ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo(25, 20); ctx.lineTo(25, 44); ctx.lineTo(45, 32); ctx.closePath(); ctx.fill(); ctx.stroke();
  }],
  photo: [200, 230, (ctx, w, h, { C, T }) => {
    plate(ctx, 0, 0, w, h, 0, C.paper);
    font(ctx, 500, 13);
    words(ctx, T.photo, 14, 214, C.muted);
  }],
  note: [190, 190, (ctx, w, h, { C, T }) => {
    plate(ctx, 0, 0, w, h, 0, C.yellow);
    font(ctx, 600, 13);
    words(ctx, T.noteHead, 18, 34, "#6B4A00");
    font(ctx, 500, 22.5, SERIF);
    T.note.forEach((line, i) => words(ctx, line, 18, 78 + i * 31, C.ink));
  }],
  feed: [240, 156, (ctx, w, h, { C, T }) => {
    plate(ctx, 0, 0, w, h, 0, C.warm);
    plate(ctx, 16, 16, 34, 34, 9, C.orange);
    glyph(ctx, "feed", 22, 22, 22, C.ink, { width: 2.6 });
    font(ctx, 600, 15);
    words(ctx, T.feed, 60, 39, C.ink);
    font(ctx, 400, 13.5);
    T.stories.forEach((line, i) => {
      ctx.fillStyle = C.line;
      ctx.fillRect(16, 62 + i * 29, w - 32, 1);
      words(ctx, line, 16, 82 + i * 29, C.muted);
    });
  }],

  // ── Caption ──
  sheet: [340, 404, (ctx, w, h, { C, T }) => {
    plate(ctx, 0, 0, w, h, 0, C.paper);
    font(ctx, 600, 15);
    words(ctx, T.caption, 24, 38, C.ink);
    font(ctx, 500, 12.5);
    const wide = ctx.measureText(T.voice).width + 22;
    plate(ctx, w - 24 - wide, 21, wide, 25, 12.5, C.cream);
    words(ctx, T.voice, w - 13 - wide, 38, C.muted);
    ctx.fillStyle = C.line;
    ctx.fillRect(24, 58, w - 48, 1.2);
  }],
  // The written lines, one below the other on a clear sheet; each is its own print in the scene.
  text: [340, 404, (ctx, w, h, { C, T }) => {
    for (const line of captionLines(T)) {
      font(ctx, line.weight, line.size);
      words(ctx, line.text, 24, line.y, line.tag ? C.rust : C.ink);
    }
  }],
  fact: [150, 34, (ctx, w, h, { C, T }) => {
    plate(ctx, 0, 0, w, h, 0, C.yellow);
    glyph(ctx, "check", 11, 8, 18, C.ink, { width: 3 });
    font(ctx, 600, 14);
    fit(ctx, [T.fact], 600, 14, 104);
    words(ctx, T.fact, 35, 22, C.ink);
  }],

  tick: [36, 36, (ctx, w, h, { C }) => { plate(ctx, 0, 0, w, h, 0, C.yellow); glyph(ctx, "check", 8, 8, 20, C.ink, { width: 3 }); }],

  // ── Design ──
  title: [212, 104, (ctx, w, h, { C, T }) => {
    plate(ctx, 0, 0, w, h, 0, C.paper);
    font(ctx, 700, 9.5);
    const wide = ctx.measureText(T.badge).width + 13;
    plate(ctx, 13, 12, wide, 16.5, 4, C.yellow);
    words(ctx, T.badge, 19.5, 23.8, C.ink);
    font(ctx, 500, 17.6);
    words(ctx, T.headline[0], 13, 50, C.ink);
    font(ctx, 800, 17.6);
    words(ctx, T.headline[1], 13, 71.5, C.ink);
    font(ctx, 400, 9);
    words(ctx, T.source, 13, 90, C.muted);
  }],
  logo: [106, 25, (ctx, w, h, { logo }) => { if (logo) ctx.drawImage(logo, 0, 0, w, (w * logo.height) / logo.width); }],
  ring: [236, 128, (ctx, w, h, { C }) => {
    ctx.strokeStyle = C.orange;
    ctx.lineWidth = 3;
    outline(ctx, 8, 8, w - 16, h - 16, 12); ctx.stroke();
    for (const x of [8, w - 8]) for (const y of [8, h - 8]) {
      ctx.fillStyle = C.paper;
      outline(ctx, x - 6, y - 6, 12, 12, 3); ctx.fill(); ctx.stroke();
    }
  }],
  pane: [240, 427, (ctx, w, h, { dark }) => {
    ctx.fillStyle = dark ? "rgba(255,246,229,.05)" : "rgba(255,255,255,.07)";
    ctx.strokeStyle = dark ? "rgba(255,246,229,.6)" : "rgba(26,26,26,.5)";
    ctx.lineWidth = 1.8;
    outline(ctx, 1.5, 1.5, w - 3, h - 3, 19); ctx.fill(); ctx.stroke();
  }],
  board: [500, 208, (ctx, w, h, { C, T }) => {
    plate(ctx, 0, 0, w, h, 0, C.warm);
    ctx.fillStyle = C.cream;
    ctx.fillRect(0, 0, 84, h);
    ctx.fillStyle = C.line;
    ctx.fillRect(84, 0, 1.4, h);
    ctx.fillRect(0, 40, w, 1.4);
    font(ctx, 500, 12);
    for (let s = 0; s <= 10; s++) {
      ctx.fillStyle = C.line;
      ctx.fillRect(100 + s * 38, 30, 1.2, 10);
      if (s % 2 === 0) words(ctx, String(s), 104 + s * 38, 24, C.faint);
    }
    font(ctx, 600, 13.5);
    T.rows.forEach((row, i) => words(ctx, row, 18, 67 + i * 39, C.ink));
  }],
  wave: [380, 26, (ctx, w, h, { C }) => {
    plate(ctx, 0, 0, w, h, 0, C.yellow);
    ctx.fillStyle = "rgba(26,26,26,.55)";
    for (let x = 8, i = 0; x < w - 8; x += 5, i++) {
      const tall = 3 + 15 * Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.23 + 1));
      outline(ctx, x, (h - tall) / 2, 2.4, tall, 1.2); ctx.fill();
    }
  }],

  // ── The other two designs ──
  cover: [260, 325, (ctx, w, h, { C, T }) => {
    font(ctx, 600, 14);
    plate(ctx, 20, 20, 46, 26, 13, C.ink);
    ctx.textAlign = "center";
    words(ctx, "1/5", 43, 38, C.cream);
    ctx.textAlign = "left";
    font(ctx, 500, 32, SERIF);
    T.cover.forEach((line, i) => words(ctx, line, 20, 242 + i * 32, C.ink));
    for (let i = 0; i < 5; i++) plate(ctx, i ? 32 + i * 9 : 20, 296, i ? 5 : 16, 5, 2.5, i ? "rgba(26,26,26,.35)" : C.ink);
  }],
  quote: [280, 280, (ctx, w, h, { C, T }) => {
    plate(ctx, 0, 0, w, h, 0, C.yellow);
    font(ctx, 700, 120, SERIF);
    words(ctx, "“", 16, 110, C.orange);
    const size = fit(ctx, T.quote, 500, 40, 222, SERIF);
    T.quote.forEach((line, i) => words(ctx, line, 24, 134 + i * size * 1.05, C.ink));
    font(ctx, 600, 13);
    words(ctx, `@${T.handle}`, 24, 254, "#6B4A00");
  }],

  // ── Out in the world ──
  tiktok: [232, 492, (ctx, w, h, { T }) => {
    plate(ctx, 0, 0, w, h, 0, "#0B0B0B");
    const y = 452;
    ctx.strokeStyle = ctx.fillStyle = "rgba(255,255,255,.62)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(28, y, 7, 0, 7); ctx.arc(204, y, 7, 0, 7); ctx.fill();
    outline(ctx, 66, y - 7, 14, 14, 4); ctx.stroke();
    outline(ctx, 152, y - 7, 14, 14, 4); ctx.stroke();
    plate(ctx, 100, y - 10, 32, 20, 6, "#FFFFFF");
    ctx.fillStyle = "#0B0B0B";
    ctx.fillRect(115, y - 5, 2.4, 10);
    ctx.fillRect(111.2, y - 1.2, 10, 2.4);
  }],
  // Printed over the video once it has landed.
  tiktokOver: [232, 412, (ctx, w, h, { C, T }) => {
    const shade = ctx.createLinearGradient(0, 290, 0, h);
    shade.addColorStop(0, "rgba(11,11,11,0)");
    shade.addColorStop(1, "rgba(11,11,11,.72)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 290, w, h - 290);
    font(ctx, 700, 12.5);
    words(ctx, `@${T.handle}`, 14, 358, "#FFFFFF");
    font(ctx, 400, 11.5);
    T.post.forEach((line, i) => words(ctx, line, 14, 374 + i * 14.5, "#FFFFFF"));
    glyph(ctx, "heart", 197, 288, 24, C.orange, { fill: true });
    glyph(ctx, "bubble", 197, 325, 24, "#FFFFFF", { fill: true });
    glyph(ctx, "share", 197, 361, 24, "#FFFFFF", { fill: true });
  }],
  instagram: [232, 492, (ctx, w, h, { C, T }) => {
    plate(ctx, 0, 0, w, h, 0, C.screen);
    profile(ctx, C, T.handle, 26);
    ctx.fillStyle = C.screenMuted;
    for (const x of [204, 210, 216]) { ctx.beginPath(); ctx.arc(x, 40, 1.7, 0, 7); ctx.fill(); }
    const y = 372;
    glyph(ctx, "heart", 12, y, 23, C.orange, { fill: true });
    glyph(ctx, "bubble", 44, y, 23, C.screenText, { width: 1.8 });
    glyph(ctx, "send", 76, y, 22, C.screenText, { width: 1.8 });
    glyph(ctx, "save", 200, y, 22, C.screenText, { width: 1.8 });
    for (let i = 0; i < 5; i++) { ctx.fillStyle = i ? C.screenLine : C.orange; ctx.beginPath(); ctx.arc(104 + i * 9 + 6, y + 12, i ? 2.4 : 3, 0, 7); ctx.fill(); }
    post(ctx, C, T, 418);
  }],
  facebook: [232, 492, (ctx, w, h, { C, T }) => {
    plate(ctx, 0, 0, w, h, 0, C.screen);
    profile(ctx, C, T.handle, 26, T.now);
    font(ctx, 400, 12.5);
    T.post.forEach((line, i) => words(ctx, line, 14, 82 + i * 16, C.screenText));
    ctx.fillStyle = C.screenLine;
    ctx.fillRect(14, 388, w - 28, 1.2);
    font(ctx, 600, 10.5);
    ["heart", "bubble", "share"].forEach((name, i) => {
      const x = [14, 82, 162][i];
      glyph(ctx, name, x, 400, 16, i ? C.screenMuted : C.orange, { width: 2, fill: !i });
      words(ctx, T.like[i], x + 20, 412, i ? C.screenMuted : C.screenText);
    });
  }],
};

function profile(ctx, C, name, y, note) {
  plate(ctx, 12, y, 28, 28, 14, C.yellow);
  ctx.fillStyle = C.ink;
  font(ctx, 700, 14, SERIF);
  ctx.textAlign = "center";
  ctx.fillText(name[0].toUpperCase(), 26, y + 19);
  ctx.textAlign = "left";
  font(ctx, 700, 12.5);
  words(ctx, name, 48, y + (note ? 12 : 18.5), C.screenText);
  if (note) { font(ctx, 400, 10.5); words(ctx, note, 48, y + 26, C.screenMuted); }
}
function post(ctx, C, T, y) {
  font(ctx, 700, 12);
  words(ctx, T.handle, 14, y, C.screenText);
  const x = 14 + ctx.measureText(`${T.handle} `).width;
  font(ctx, 400, 12);
  // The first line continues after the name, the rest below it.
  const line = `${T.post[0]} ${T.post[1]}`.split(" ");
  let row = "", at = x, top = y;
  for (const word of line) {
    if (at + ctx.measureText(`${row}${word}`).width > 218) { words(ctx, row, at, top, C.screenText); row = ""; at = 14; top += 16; }
    row += `${word} `;
  }
  words(ctx, row, at, top, C.screenText);
}

/** The caption's lines with their place on the sheet, in points from the top. */
export function captionLines(T) {
  const lines = [];
  let y = 100;
  T.title.forEach((text) => { lines.push({ text, size: 29, weight: 700, y, kind: "title" }); y += 34; });
  y += 12;
  T.body.forEach((text) => { lines.push({ text, size: 18.6, weight: 400, y, kind: "body" }); y += 28.5; });
  y += 13;
  lines.push({ text: T.ask, size: 18.6, weight: 400, y, kind: "ask" });
  y += 34;
  lines.push({ text: T.tags, size: 17.5, weight: 500, y, kind: "tag", tag: true });
  return lines;
}

/** Where a marker stroke goes under part of a line: [left, width] in points. */
export function markBox(ctx, line, part) {
  font(ctx, line.weight, line.size);
  const before = line.text.slice(0, line.text.indexOf(part));
  return [24 + ctx.measureText(before).width - 3, ctx.measureText(part).width + 6];
}
export function lineWidth(ctx, line) { font(ctx, line.weight, line.size); return ctx.measureText(line.text).width; }

/** A pill with an optional glyph; `tone` names its two colours in the palette. */
export function pill(w, h, tone, content) {
  return [w, h, (ctx, _w, _h, look) => {
    const { C } = look;
    const [back, front] = tone(C);
    plate(ctx, 0, 0, w, h, 0, back);
    const { icon, text } = content(look);
    const mark = icon ? h * 0.5 : 0, gap = mark ? h * 0.18 : 0;
    const size = fit(ctx, [text], 600, h * 0.42, w - h * 0.7 - mark - gap);
    const total = mark + gap + ctx.measureText(text).width;
    const x = (w - total) / 2;
    if (icon) glyph(ctx, icon, x, (h - mark) / 2, mark, front, { width: 2.2 });
    words(ctx, text, x + mark + gap, h / 2 + size * 0.36, front);
  }];
}
