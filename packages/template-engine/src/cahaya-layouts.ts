import { escapeEditorialText as esc } from "./editorial-designs";
import { CAHAYA_ROWS, creditLine, splitDate, type CahayaKind } from "./cahaya-templates";
import { LINE_RISE, PLAIN_PAGE, t, u } from "./light-effects";
import {
  PAPER_SHADE, crop, blurLayer, blurredPhoto, creditText, footLine, glassCard, glassEdge, glassPanel, k, keyLine, mascotImage, panelFilm, paper, paperEdge, photoBox, textBox, title, topShade, w, wash,
  type CahayaDrawing, type CahayaPage, type CahayaPhoto,
} from "./cahaya-parts";

/**
 * The Cahaya family's layouts next to the first three (cahaya.ts): each takes the page's texts and
 * pictures and gives back its layers and its copy. Numbers are the design's, px of a 1080-wide page.
 */

/** The emphasised words of a large thin title: heavier, and on light pages on a block of yellow. */
const HEAVY_WORD = (dark: boolean) => (dark
  ? `.hl strong,.hl em{font-weight:500}`
  : `.hl strong,.hl em{font-weight:500;background:linear-gradient(180deg,rgba(238,255,51,0) 12%,#EEFF33 12%,#EEFF33 96%,rgba(238,255,51,0) 96%);padding:0 .1em 0 .06em;margin:0 0 0 -.06em}`);
const DARK_TOP = (rest: string) => `linear-gradient(180deg,${topShade("gelap")},${rest})`;
const PHOTO_SHADE = wash(`linear-gradient(180deg,${topShade("terang")})`);
const WHITE_SHADE = wash(PAPER_SHADE);
/** The page's y of a line whose right end is at `top`, at x. */
const onLine = (top: number, x: number) => top + LINE_RISE * (1 - x / 1080);
/** A light theme's shade behind the logo when the photo is dark or bright at the top. */
const shades = (page: CahayaPage, light: "foto" | "putih" | "tanpa") => (page.dark || light === "tanpa" ? {} : light === "foto" ? { shade: PHOTO_SHADE, onPhoto: true } : { shade: WHITE_SHADE });

const signature = (page: CahayaPage) => page.extra || (page.mascotName ? `Kata ${page.mascotName}` : "Catatan");
const body = (text: string, size: number, style = "") => (text ? `<p class="isi sm summary" style="font-size:${t(size)}${style ? `;${style}` : ""}">${esc(text)}</p>` : "");

/** News told by the mascot, who stands before the photo and behind the glass. */
function maskot(page: CahayaPage): CahayaDrawing {
  const { dark } = page, top = 828, src = page.mascot("tunjuk");
  return {
    layers: photoBox(page, { top: 0, height: 960, filter: dark ? "brightness(.62) contrast(1.08)" : "brightness(1.06)" })
      + (dark ? wash(DARK_TOP(`${k(0)} 100%`)) : wash(w(0.34), `top:0;height:${u(960)}`))
      + mascotImage(src, { left: 330, top: 250, size: 760 })
      + glassPanel(top, blurLayer(blurredPhoto(page.photos.main) + mascotImage(src, { left: 420, top: 340, size: 760 }), { blur: 46, brightness: dark ? 0.42 : 1.4, saturate: dark ? 1.15 : 1.6 }) + panelFilm(page, top))
      + glassEdge(page, top),
    ...shades(page, "putih"),
    copy: textBox({ left: 80, right: 40, top: 1002, height: 270 }, title(page, "kaca-judul", 92))
      + footLine(keyLine(page, page.summary, 38), creditText(creditLine(page.source))),
  };
}

/** A release date as large as the page: the photo above, the day in thin figures, the year beside it. */
function tanggal(page: CahayaPage): CahayaDrawing {
  const { dark } = page, date = splitDate(page.summary);
  const side = keyLine(page, date.year, 50, { cls: "" }) + creditText(creditLine(page.source));
  return {
    layers: photoBox(page, { top: 0, height: 960, placeholder: `left:0;right:0;top:0;height:${u(860)}` })
      + (dark ? wash(DARK_TOP(`${k(0)} 42%,${k(0.9)} 60%,${k(1)} 66%`)) + page.beam(449) : paper(758) + page.beam(449) + paperEdge(page, 758)),
    ...shades(page, "foto"),
    copy: textBox({ left: 80, width: side ? 620 : 960, top: 902, height: 112 }, title(page, "kaca-judul", 50, "line-height:1.1"))
      + textBox({ left: 60, right: 40, top: 1040, height: 330 }, `<div class="tanggal sm summary"><span>${esc(date.day)}</span></div>`, { free: true, long: true })
      + (side ? `<div class="samping" style="top:${u(dark ? 902 : 906)};gap:${u(dark ? 16 : 22)}">${side}</div>` : ""),
    css: `.tanggal{font-stretch:88%;font-weight:200;font-size:${t(404)};line-height:.8;letter-spacing:-.045em;white-space:nowrap}
  .samping{position:absolute;right:${u(80)};display:flex;flex-direction:column;align-items:flex-end;max-width:${u(330)};text-align:right}`,
  };
}

/** Years along the line of light, the last one marked. */
function kronologi(page: CahayaPage): CahayaDrawing {
  const { dark } = page, top = 748, rows = page.rows(CAHAYA_ROWS.kronologi!.max);
  const step = 980 / Math.max(2, rows.length), credit = creditLine(page.source);
  // The title's last line runs beside the credit: a shape keeps the words clear of it.
  const room = credit ? `<i class="ruang" style="width:${u(Math.min(480, credit.length * 14 + 24))}"></i>` : "";
  const points = rows.map((row, i) => {
    const x = 106 + i * step, y = onLine(top, x), last = i === rows.length - 1;
    const size = last ? (dark ? 26 : 30) : 16;
    return `<i class="titik${last ? " titik--akhir" : ""}" style="left:${u(x - size / 2)};top:${u(y - size / 2)};width:${u(size)};height:${u(size)}"></i>`
      + `<div class="tahun${last ? " tahun--akhir" : ""}" data-fit style="left:${u(x - 12)};top:${u(y + 34)};width:${u(step - 9)};height:${u(200)}"><div><b>${last && !dark ? `<mark>${esc(row.value)}</mark>` : esc(row.value)}</b><span>${esc(row.label)}</span></div></div>`;
  }).join("");
  return {
    layers: photoBox(page, { top: 0, height: 1000, filter: `brightness(${dark ? 1.12 : 1.35})` })
      + (dark ? wash(DARK_TOP(`${k(0)} 40%,${k(0.86)} 60%,${k(1)} 68%`)) + page.beam(439) : paper(top) + page.beam(439) + paperEdge(page, top)),
    ...shades(page, "foto"),
    copy: points
      + textBox({ left: 80, right: 40, top: 1100, height: 280 }, room + title(page, "cahaya", 138), { free: true })
      + footLine("", creditText(credit)),
    css: `.titik{position:absolute;border-radius:50%;background:${dark ? "#FFFFFA" : "#141414"}${dark ? `;box-shadow:0 0 ${u(18)} ${u(2)} rgba(238,255,51,.5)` : ""}}
  .titik--akhir{background:#EEFF33;${dark ? `box-shadow:0 0 ${u(34)} ${u(8)} rgba(238,255,51,.75)` : `border:${u(6)} solid #141414`}}
  .tahun{position:absolute}
  .tahun b{display:block;font-stretch:88%;font-weight:300;font-size:${t(84)};line-height:1;letter-spacing:-.045em}
  .tahun span{display:block;max-width:84%;margin-top:${u(12)};font-weight:400;font-size:${t(30)};line-height:1.16;overflow-wrap:break-word;text-wrap:balance}
  ${dark ? ".tahun--akhir{color:#EEFF33}" : ".tahun mark{background:#EEFF33;color:inherit;padding:0 .12em;margin-left:-.08em}"}
  .ruang{float:right;height:${u(276)};shape-outside:inset(${u(216)} 0 0 0)}`,
  };
}

/** Two photos, the glass band between them and a line on each of its edges. */
function duafoto(page: CahayaPage): CahayaDrawing {
  const { dark } = page, { main, second } = page.photos;
  const band = `polygon(0 ${u(640)},100% ${u(538)},100% ${u(898)},0 ${u(1000)})`;
  const film = dark
    ? `linear-gradient(174.6deg,${w(0.18)} 0,${w(0.05)} ${u(170)},${w(0)} ${u(300)})`
    : `linear-gradient(174.6deg,${w(0.7)} ${u(100)},${w(0.82)} ${u(260)},${w(0.7)} ${u(460)})`;
  return {
    layers: photoBox(page, { top: 0, height: 700, filter: dark ? undefined : "brightness(1.18)", placeholder: `left:0;right:0;top:0;height:${u(560)}` })
      + photoBox(page, { top: 800, height: 640, filter: dark ? undefined : "brightness(1.1)", placeholder: `left:0;right:0;top:${u(180)};height:${u(300)}` }, second)
      + (dark ? wash(DARK_TOP(`${k(0)} 84%,${k(0.85)} 100%`)) : "")
      + `<div class="kaca" aria-hidden="true" style="clip-path:${band}">`
      + blurLayer(blurredPhoto(main, { left: 0, top: 60, height: 900 }) + blurredPhoto(second, { left: 0, top: 900, height: 720 }), { blur: 44, brightness: dark ? 0.42 : 1.7, saturate: dark ? 1.2 : 1.3 })
      + wash(film, `top:${u(538)};height:${u(462)}`) + `</div>`
      + page.beam(229) + page.beam(589)
      + (dark ? "" : paperEdge(page, 538) + paperEdge(page, 898)),
    ...(dark ? {} : { shade: PHOTO_SHADE + wash(`linear-gradient(180deg,${k(0)} 82%,${k(0.72)} 100%)`), onPhoto: true }),
    copy: textBox({ left: 80, right: 40, top: 674, height: 236 }, title(page, "cahaya", 106), { free: true })
      + footLine(keyLine(page, page.summary, 32, { plain: true }), creditText(creditLine(page.source))),
    // The bottom line stands on the second photo.
    css: `.kaki{color:#FFFFFA}`,
  };
}

/** The whole story in two sentences on a card of glass. */
function ringkasan(page: CahayaPage): CahayaDrawing {
  const { dark } = page;
  return {
    layers: photoBox(page, { top: -70, height: 1512, filter: dark ? undefined : "brightness(1.08)" })
      + (dark ? wash(`linear-gradient(180deg,${topShade("gelap")})`) : "")
      + glassCard(page, 817, blurredPhoto(page.photos.main), { brightness: dark ? 0.42 : 1.4 }),
    ...shades(page, "foto"),
    copy: textBox({ left: 96, right: 40, top: 934, height: 182 }, title(page, "kaca-judul", 84), { free: true })
      + textBox({ left: 96, right: 110, top: 1136, height: 200 }, body(page.summary, 36, "line-height:1.36"))
      + footLine(keyLine(page, page.extra, 38, { cls: "" }), creditText(creditLine(page.source)), { left: 96, right: 96, bottom: dark ? 88 : 90 }),
  };
}

/** News with the mascot's own note on a card of glass. */
function catatan(page: CahayaPage): CahayaDrawing {
  const { dark } = page, top = 1007, src = page.mascot("tawa");
  const clip = `polygon(${u(48)} ${u(0)},${u(1032)} ${u(0)},${u(1032)} ${u(1392)},${u(48)} ${u(1392)})`;
  return {
    layers: photoBox(page, { top: 0, height: 1440, filter: dark ? undefined : "brightness(1.3)", placeholder: `left:0;right:0;top:0;height:${u(690)}` })
      + (dark ? wash(DARK_TOP(`${k(0)} 34%,${k(0.72)} 54%,${k(0.9)} 74%`)) : wash(`linear-gradient(174.6deg,${w(0)} 38%,${w(0.86)} 54%,#FFFFFA 70%)`))
      + glassCard(page, top, blurredPhoto(page.photos.main), { brightness: dark ? 0.42 : 2.2 }, [0.5, 0.7, 0.84])
      + (src ? `<div class="lapis" style="top:0;height:100%;clip-path:${clip}">${mascotImage(src, { left: 500, top: 860, size: 532 })}</div>` : ""),
    ...shades(page, "foto"),
    copy: textBox({ left: 80, right: 40, top: 716, height: 190 }, title(page, "kaca-judul", 84), { free: true })
      + textBox({ left: 96, width: src ? 420 : 880, top: 1150, height: 226 }, keyLine(page, signature(page), 34, { cls: "" }) + body(page.summary, 34, `margin-top:${u(dark ? 16 : 22)}`), { free: true }),
  };
}

/** A quote over the photo of the person who said it. */
function kutipan(page: CahayaPage): CahayaDrawing {
  const { dark } = page;
  const said = page.headline.replace(/^["“”']+|["“”']+$/g, "");
  return {
    layers: photoBox(page, { top: -60, height: 1440, filter: dark ? "brightness(.8) saturate(.9)" : "brightness(1.25)", placeholder: `left:0;right:0;top:${u(60)};height:${u(400)}` })
      + (dark
        ? wash(`linear-gradient(180deg,${k(0.6)} 0%,${k(0.15)} 20%,${k(0.3)} 34%,${k(0.78)} 52%,${k(0.86)} 74%,${k(0.99)} 90%)`)
        : wash(`linear-gradient(174.6deg,${w(0)} 16%,${w(0.55)} 34%,${w(0.88)} 46%,#FFFFFA 66%)`))
      + page.beam(799),
    ...shades(page, "foto"),
    copy: textBox({ left: 80, right: 60, top: 420, bottom: 372 }, said ? `<h1 class="hl headline cahaya ujar" style="font-size:${t(132)}"><span class="petik">“</span>${said}”</h1>` : "", { cls: "kotak--bawah", free: true })
      + (page.summary || page.source ? `<div class="penutur">${page.summary ? `<span class="info sm summary" style="font-size:${u(46)}">${esc(page.summary)}</span>` : ""}${creditText(page.source)}</div>` : ""),
    css: `.ujar{text-wrap:wrap;line-height:1.02;text-indent:-.42em;padding-left:.42em;margin-left:-.42em}${dark ? ".petik{color:#EEFF33}" : ""}
  .penutur{position:absolute;left:${u(80)};right:${u(80)};bottom:${u(72)};display:flex;flex-direction:column;gap:${u(10)}}`,
  };
}

/** A rumour: the photo behind frosted glass, clear only between two lines. It always says it is not confirmed. */
function rumor(page: CahayaPage): CahayaDrawing {
  const { dark } = page;
  const film = dark
    ? wash(`linear-gradient(174.6deg,${w(0.12)} 0,${w(0.03)} ${u(300)},${w(0)} ${u(500)})`) + wash(`linear-gradient(180deg,${k(0)} 50%,${k(0.55)} 100%)`)
    : wash(`linear-gradient(180deg,${w(0.62)} 0%,${w(0.66)} 45%,${w(0.86)} 100%)`);
  return {
    layers: blurLayer(blurredPhoto(page.photos.main), { blur: 52, brightness: dark ? 0.4 : 1.7, saturate: dark ? 1.1 : 1.3 }) + film
      + (dark ? "" : page.beam(59) + page.beam(305))
      + photoBox(page, { top: 70, height: 1440, clip: `polygon(0 ${u(400)},100% ${u(298)},100% ${u(544)},0 ${u(646)})`, placeholder: `left:0;right:0;top:${u(400)};height:${u(150)}`, placeholderSize: "md" })
      + (dark ? page.beam(59, 0.85) + page.beam(305, 0.85) : paperEdge(page, 368) + paperEdge(page, 614)),
    copy: textBox({ left: 80, right: 40, top: 800, height: 470 }, title(page, "cahaya", 150))
      + footLine(keyLine(page, "Belum dikonfirmasi", 44, { cls: "" }), creditText(creditLine(page.source))),
  };
}

/** A memorial: black and white, the one-colour logo, a name and its years. */
function duka(page: CahayaPage): CahayaDrawing {
  const { dark } = page;
  return {
    layers: photoBox(page, { top: -90, height: 1440, filter: dark ? "grayscale(1) contrast(1.12) brightness(.78)" : "grayscale(1) contrast(.92) brightness(1.3)" })
      + (dark ? wash(`linear-gradient(180deg,${k(0.55)} 0%,${k(0.3)} 11%,${k(0)} 24%,${k(0)} 46%,${k(0.88)} 68%,${k(0.99)} 80%)`) : paper(908))
      + page.beam(599, 0.8),
    ...shades(page, "putih"),
    copy: textBox({ left: 80, right: 40, top: 1066, height: 176 }, title(page, "cahaya", 168), { free: true })
      + (page.summary ? textBox({ left: 80, right: 80, top: 1254, height: 70 }, `<p class="cahaya sm summary" style="font-size:${t(62)}">${esc(page.summary)}</p>`, { free: true }) : "")
      + footLine(creditText(page.source), ""),
  };
}

/** An opinion that fills the page, the photo only a shade behind it. */
function hottake(page: CahayaPage): CahayaDrawing {
  const { dark } = page;
  return {
    layers: photoBox(page, { top: 0, height: 1440, filter: dark ? "brightness(.34) saturate(.7)" : "brightness(1.7) saturate(.9)", placeholder: `left:${u(80)};right:${u(80)};top:${u(1060)};height:${u(220)}`, placeholderSize: "md" })
      + wash(dark ? `linear-gradient(180deg,${k(0.3)} 0%,${k(0.3)} 70%,${k(0.95)} 88%)` : `linear-gradient(180deg,${w(0.74)} 0%,${w(0.8)} 70%,#FFFFFA 90%)`)
      + page.beam(799),
    copy: textBox({ left: 72, right: 40, top: 236, height: 810 }, title(page, "cahaya", 196, "line-height:.98"))
      + footLine(keyLine(page, page.summary, 44, { plain: true }), creditText(creditLine(page.source))),
    css: HEAVY_WORD(dark),
  };
}

/** A review: a person's score, the verdict and what is good or not. */
function ulasan(page: CahayaPage): CahayaDrawing {
  const { dark } = page, top = 638, rows = page.rows(CAHAYA_ROWS.ulasan!.max);
  const missing = page.slots.on ? `<p class="kosong" style="left:${u(80)};top:${u(830)}">Isi skornya<br>di panel Teks</p>` : "";
  return {
    layers: photoBox(page, { top: 0, height: 810, filter: dark ? undefined : "brightness(1.12)", placeholder: `left:0;right:0;top:0;height:${u(730)}` })
      + (dark ? wash(`linear-gradient(180deg,${topShade("gelap")})`) : "")
      + glassPanel(top, blurLayer(blurredPhoto(page.photos.main), { blur: 46, brightness: dark ? 0.36 : 1.7, saturate: dark ? 1.15 : 1.6 }) + panelFilm(page, top))
      + glassEdge(page, top),
    ...shades(page, "foto"),
    copy: (page.number ? textBox({ left: 62, width: 478, top: 772, height: 300 }, `<div class="skor"><span>${esc(page.number)}</span></div>`, { free: true }) : missing)
      + textBox({ left: 560, right: 80, top: 800, height: 290 }, title(page, "kaca-judul", 56) + body(page.summary, 32, `margin-top:${u(22)};line-height:1.32`), { free: true })
      + (rows.length ? textBox({ left: 80, right: 80, top: 1108, height: 216 }, `<div class="alasan">${rows.map((row) => `<p><b>${row.value === "-" || row.value === "–" ? "–" : "+"}</b><span>${esc(row.label)}</span></p>`).join("")}</div>`) : "")
      + footLine(creditText(creditLine(page.source)), ""),
    css: `.skor{font-stretch:88%;font-weight:200;font-size:${t(330)};line-height:.9;letter-spacing:-.06em;white-space:nowrap}
  .alasan p{display:flex;gap:${t(22)};padding:${t(15)} 0;border-top:${u(1)} solid ${dark ? w(0.3) : "rgba(20,20,20,.3)"};font-weight:400;font-size:${t(32)};line-height:1.2}
  .alasan b{flex:none;width:${t(24)};font-weight:600;color:${dark ? "#FF9ECF" : "#C2186B"}}`,
  };
}

/** A follower's question, the mascot thinking it over. */
function tanya(page: CahayaPage): CahayaDrawing {
  const { dark } = page, src = page.mascot("pikir");
  const line = page.source || (page.mascotName ? `Geser, ${page.mascotName} yang jawab` : "Geser untuk jawabannya");
  return {
    layers: wash(PLAIN_PAGE[page.s.theme]) + page.beam(649) + mascotImage(src, { left: 300, top: 690, size: 780 })
      + (dark && src ? wash(`linear-gradient(180deg,${k(0)} 0%,${k(0)} 78%,${k(0.85)} 100%)`) : ""),
    copy: (page.summary ? `<p class="penanya sm summary">${esc(page.summary)}</p>` : "")
      + textBox({ left: 80, right: 40, top: 284, height: 400 }, title(page, "cahaya", 120), { free: true })
      + `<p class="ajakan src source" style="width:${u(src ? 300 : 920)}">${esc(line)}</p>`,
    css: `.penanya{position:absolute;left:${u(80)};right:${u(80)};top:${u(232)};font-weight:400;font-size:${u(32)};line-height:1.2}
  .ajakan{position:absolute;left:${u(80)};bottom:${u(72)};font-stretch:112%;font-weight:500;letter-spacing:-.035em;font-size:${u(38)};line-height:1.12}`,
  };
}

/** A list's cover: how many, and of what. */
function daftar(page: CahayaPage): CahayaDrawing {
  const { dark } = page, count = page.number || (page.itemCount ? String(page.itemCount) : "");
  return {
    layers: photoBox(page, { top: 0, height: 1440, filter: dark ? undefined : "brightness(1.12)" })
      + (dark ? wash(DARK_TOP(`${k(0)} 38%,${k(0.86)} 62%,${k(0.99)} 76%`)) + page.beam(519) : paper(828) + page.beam(519) + paperEdge(page, 828)),
    ...shades(page, "foto"),
    copy: (count ? textBox({ left: 56, width: 324, top: 948, height: 450 }, `<div class="jumlah"><span>${esc(count)}</span></div>`, { free: true }) : "")
      + textBox({ left: count ? 400 : 80, right: 40, top: 976, height: 392 }, title(page, "cahaya", 116)),
    css: `.jumlah{font-stretch:88%;font-weight:200;font-size:${t(560)};line-height:.8;letter-spacing:-.045em;white-space:nowrap}`,
  };
}

/** One item of the list on a card of glass. */
function daftarIsi(page: CahayaPage): CahayaDrawing {
  const { dark } = page, own = page.number || String(Math.max(1, page.itemNumber));
  return {
    layers: photoBox(page, { top: 0, height: 1440, filter: dark ? undefined : "brightness(1.25)" })
      + (dark ? wash(`linear-gradient(180deg,${topShade("gelap")})`) : "")
      + glassCard(page, 867, blurredPhoto(page.photos.main), { brightness: dark ? 0.42 : 3.4 }),
    ...shades(page, "foto"),
    copy: textBox({ left: 88, width: 214, top: 1030, height: 250 }, `<div class="nomor nomor--kartu"><span>${esc(own)}</span></div>`, { free: true })
      + textBox({ left: 320, right: 84, top: 1004, height: 372 },
        title(page, "kaca-judul", 84)
        + (page.badge ? `<p class="keterangan">${esc(page.badge)}</p>` : "")
        + body(page.summary, 42, `margin-top:${t(20)};line-height:1.36;text-wrap:balance`), { free: true }),
    css: `.nomor--kartu{font-size:${t(300)}}
  .keterangan{margin-top:${t(16.6)};font-weight:500;font-size:${t(32)};line-height:1.2;color:${dark ? "#9EC5FF" : "#1D57C4"}}`,
  };
}

/** The list's last page: the mascot over a card with the accounts. */
function daftarPenutup(page: CahayaPage): CahayaDrawing {
  const { dark } = page, top = 867, src = page.mascot("jempol");
  return {
    layers: wash(PLAIN_PAGE[page.s.theme]) + page.beam(149, dark ? 0.9 : 0.95)
      + (src ? `<div class="lapis" style="top:0;height:100%;clip-path:polygon(0 0,100% 0,100% ${u(862)},0 ${u(964)})">${mascotImage(src, { left: -6, top: 176, size: 940 })}</div>` : "")
      + glassCard(page, top, mascotImage(src, { left: 84, top: 266, size: 940 }), { blur: 60, brightness: dark ? 0.42 : 1.04 }, [0.4, 0.7, 0.85]),
    copy: accounts(page, { ask: { left: 96, right: 96, top: 994, size: 36, line: 1.2 }, names: { left: 92, right: 72, top: 1058, size: 134, height: 310 } }),
    css: ACCOUNTS_CSS + glassBase(dark),
  };
}
const ACCOUNTS_CSS = `.minta{text-wrap:wrap;font-weight:400;letter-spacing:0;font-stretch:100%}`;
/** Glass over a plain page blurs that page's own colour, not a missing photo's grey. */
const glassBase = (dark: boolean) => `
  .kaca__foto{background:${dark ? "#161614" : "#F1F1EA"}}`;
function accounts(page: CahayaPage, at: { ask: { left: number; right: number; top: number; size: number; line: number }; names: { left: number; right: number; top: number; size: number; height: number } }): string {
  const names = page.summary || page.brand?.instagram || "";
  return textBox({ left: at.ask.left, right: at.ask.right, top: at.ask.top, height: at.names.top - at.ask.top - 4 }, `<h1 class="hl headline minta" style="font-size:${t(at.ask.size)};line-height:${at.ask.line}">${page.headline || "Ikuti kami"}</h1>`, { free: true })
    + (names ? textBox({ left: at.names.left, right: at.names.right, top: at.names.top, height: at.names.height }, `<p class="akun cahaya sm summary" style="font-size:${t(at.names.size)}">${esc(names).replace(/\r?\n/g, "<br>")}</p>`, { free: true }) : "");
}

// --- Panorama: one wide photo over two pages, the glass climbing from page to page --------------------
/** The wide photo's place on this page: the left or right half of 2160 px, or the page alone. */
function widePhoto(page: CahayaPage, offset = 0): { left: number; width: number } {
  const { part } = page.panorama;
  return part === "utuh" ? { left: offset, width: offset ? 1260 : 1080 } : { left: (part === "kanan" ? -1080 : 0) + offset, width: 2160 };
}
/** `floor`: the lowest step of the glass; a page with a list needs the room, wherever it stands in the carousel. */
function panorama(page: CahayaPage, copy: (top: number) => string, css = "", floor = 0): CahayaDrawing {
  const { dark } = page, { main } = page.photos, { part } = page.panorama, step = Math.max(floor, page.panorama.step), late = step > 1;
  const top = 898 - LINE_RISE * step;
  const wide = widePhoto(page), behind = widePhoto(page, page.panorama.part === "utuh" ? 0 : 90);
  // The second page of a pair shows the first one's photo: only that page has the slot.
  const own: CahayaPage = page.panorama.part === "kanan" ? { ...page, slots: { ...page.slots, on: false } } : page;
  const place = `;inset:auto;left:${u(wide.left)};top:0;width:${u(wide.width)};height:100%`;
  const sharp = `<img src="${esc(main.url)}" alt="" style="object-position:${crop(main.x)}% ${crop(main.y)}%${dark ? "" : `;filter:brightness(${late ? 1.22 : 1.12})`}${place}">`;
  const film = dark
    ? wash(`linear-gradient(174.6deg,${w(0.17)} 0,${w(0.04)} ${u(170)},${w(0)} ${u(280)})`, `top:${u(top)};height:${u(1440 - top)}`) + wash(`linear-gradient(174.6deg,${k(0)} ${u(60)},${k(0.5)} ${u(420)},${k(0.72)} ${u(700)})`, `top:${u(top)};height:${u(1440 - top)}`)
    : wash(`linear-gradient(174.6deg,${w(0.5)} ${u(70)},${w(0.76)} ${u(330)},${w(0.88)} ${u(640)})`, `top:${u(top)};height:${u(1440 - top)}`);
  return {
    layers: photoBox(own, { top: 0, height: 1440 }, main, sharp)
      + (dark ? wash(`linear-gradient(180deg,${topShade("gelap")})`) : "")
      + glassPanel(top, blurLayer(blurredPhoto(main, { left: behind.left, top: 90, width: behind.width, height: 1440, mirror: part === "kiri" ? "left" : part === "kanan" ? "right" : undefined }), { blur: 46, brightness: dark ? 0.42 : late ? 2.3 : 1.6, saturate: dark ? 1.15 : 1.6 }) + film)
      + page.beam(top - 309, dark ? 0.6 : 0.85)
      + panoramaEdge(page, top),
    ...shades(page, "foto"),
    copy: copy(top),
    css,
  };
}
/** The panorama's line has the same colour at both ends, so it runs on from slide to slide. */
const panoramaEdge = (page: CahayaPage, top: number) => (page.dark
  ? `<div class="garis" aria-hidden="true" style="top:${u(top)};height:${u(LINE_RISE + 3)};background:linear-gradient(90deg,${page.bar} 0%,${w(0.92)} 55%,${page.bar} 100%);clip-path:polygon(0 ${u(LINE_RISE)},100% 0,100% ${u(3)},0 ${u(LINE_RISE + 3)})"></div>`
  : paperEdge(page, top));

const panoramaSampul = (page: CahayaPage) => panorama(page, (top) =>
  textBox({ left: 80, right: 40, top: top + 166, height: Math.max(190, 1440 - 72 - 60 - top - 166) }, title(page, "kaca-judul", 88))
  + footLine(page.summary ? `<span class="kredit sm summary">${esc(page.summary)}</span>` : "", creditText(creditLine(page.source))));

const panoramaTeks = (page: CahayaPage) => panorama(page, (top) =>
  textBox({ left: 80, right: 80, top: top + 166, height: 1440 - 72 - 50 - top - 166 }, title(page, "kaca-judul", 78) + body(page.summary, 38, `margin-top:${u(34)}`))
  + footLine(creditText(creditLine(page.source)), ""));

function panoramaTanggal(page: CahayaPage): CahayaDrawing {
  const date = splitDate(page.summary);
  return panorama(page, (top) =>
    textBox({ left: 80, right: 40, top: top + 142, height: 70 }, title(page, "kaca-judul", 50), { free: true })
    + textBox({ left: 64, right: 40, top: top + 234, height: 262 }, `<div class="tanggal sm summary"><span>${esc(date.day)}</span></div>`, { free: true, long: true })
    + footLine(keyLine(page, date.year, 50, { cls: "" }), creditText(creditLine(page.source))),
  `.tanggal{font-stretch:88%;font-weight:200;font-size:${t(312)};line-height:.8;letter-spacing:-.045em;white-space:nowrap}`);
}

function panoramaKisi(page: CahayaPage): CahayaDrawing {
  const rows = page.rows(CAHAYA_ROWS["panorama-kisi"]!.max);
  return panorama(page, (top) =>
    textBox({ left: 80, right: 40, top: top + 166, height: 200 }, title(page, "kaca-judul", 88), { free: true })
    + (rows.length ? textBox({ left: 80, right: 80, top: top + 404, height: 1440 - 60 - top - 404 }, `<div class="kisi">${rows.map((row) => `<span>${esc(row.label)}</span>`).join("")}</div>`) : "")
    + footLine("", creditText(creditLine(page.source))),
  `.kisi{display:grid;grid-template-columns:1fr 1fr;column-gap:${u(40)}}
  .kisi span{padding:${t(17)} 0;border-top:${u(1)} solid ${page.dark ? w(0.32) : "rgba(20,20,20,.32)"};font-weight:400;font-size:${t(36)};line-height:1.2;overflow-wrap:anywhere}`, 2);
}

function panoramaLinimasa(page: CahayaPage): CahayaDrawing {
  const { dark } = page, rows = page.rows(CAHAYA_ROWS["panorama-linimasa"]!.max);
  return panorama(page, (top) =>
    textBox({ left: 80, right: 40, top: top + 164, height: 200 }, title(page, "kaca-judul", 88), { free: true })
    + (rows.length ? textBox({ left: 80, right: 80, top: top + 386, height: 1440 - 50 - top - 386 }, `<div>${rows.map((row, i) => `<p class="baris${i === rows.length - 1 ? " baris--akhir" : ""}"><b>${esc(row.value)}</b><span>${esc(row.label)}</span></p>`).join("")}</div>`) : "")
    + footLine("", creditText(creditLine(page.source))),
  `.baris{display:flex;align-items:baseline;gap:${u(44)};padding:${t(20)} 0 ${t(16)};border-top:${u(1)} solid ${dark ? w(0.32) : "rgba(20,20,20,.32)"}}
  .baris b{flex:none;width:${t(236)};font-stretch:88%;font-weight:300;font-size:${t(100)};line-height:1;letter-spacing:-.045em}
  .baris span{font-stretch:112%;font-weight:500;font-size:${t(46)};line-height:1.04;letter-spacing:-.035em}
  ${dark ? ".baris--akhir{color:#EEFF33}" : ".baris--akhir span{line-height:1;background:#EEFF33;padding:.16em .3em .2em;margin:-.16em 0 -.2em}"}`, 2);
}

/** The panorama's last page: the mascot behind glass, the line running on from the page before. */
function panoramaPenutup(page: CahayaPage): CahayaDrawing {
  const { dark } = page, top = 720, src = page.mascot("hati");
  const film = dark
    ? wash(`linear-gradient(174.6deg,${w(0.17)} 0,${w(0.04)} ${u(170)},${w(0)} ${u(280)})`, `top:${u(top)};height:${u(720)}`)
    : panelFilm(page, top, 1440, [0.36, 0.7, 0.85]);
  return {
    layers: wash(PLAIN_PAGE[page.s.theme]) + page.beam(181, dark ? 0.9 : 1) + mascotImage(src, { left: 130, top: 190, size: 820 })
      + glassPanel(top, blurLayer(mascotImage(src, { left: 220, top: 280, size: 820 }), { blur: 60, brightness: dark ? 0.42 : 1.04, saturate: dark ? 1.2 : 1.6 }) + film)
      + `<div class="garis" aria-hidden="true" style="top:${u(top)};height:${u(LINE_RISE + 3)};opacity:${dark ? 0.55 : 0.16};background:${dark ? `linear-gradient(90deg,${w(0.35)} 0%,#FFFFFA 60%,${w(0.92)} 82%,#FFFFFA 100%)` : "#141414"};clip-path:polygon(0 ${u(LINE_RISE)},100% 0,100% ${u(3)},0 ${u(LINE_RISE + 3)})"></div>`,
    copy: accounts(page, { ask: { left: 80, right: 300, top: 900, size: 38, line: 1.36 }, names: { left: 74, right: 40, top: 1040, size: 160, height: 330 } }),
    css: ACCOUNTS_CSS + glassBase(dark),
  };
}

// --- Reels covers, 1080 × 1920 -----------------------------------------------------------------------
function reels(page: CahayaPage): CahayaDrawing {
  const { dark } = page;
  return {
    reels: true,
    layers: photoBox(page, { top: -40, height: 1920, filter: dark ? undefined : "brightness(1.14)" })
      + (dark
        ? wash(`linear-gradient(180deg,${k(0.45)} 0%,${k(0.25)} 18%,${k(0)} 32%,${k(0)} 44%,${k(0.86)} 61%,${k(0.97)} 76%)`) + page.beam(679)
        : paper(988, 1920) + page.beam(679) + paperEdge(page, 988)),
    ...(dark ? {} : { shade: wash(`linear-gradient(180deg,${k(0.4)} 0%,${k(0.34)} 20%,${k(0)} 36%)`), onPhoto: true }),
    copy: textBox({ left: 80, right: 40, top: 1150, height: 400 }, title(page, "cahaya", 124), { free: true }),
  };
}
function reelsMaskot(page: CahayaPage): CahayaDrawing {
  const { dark } = page, top = 1118, src = page.mascot("tunjuk");
  return {
    reels: true,
    layers: wash(PLAIN_PAGE[page.s.theme]) + mascotImage(src, { left: 40, top: 326, size: 1010 })
      + glassPanel(top, blurLayer(mascotImage(src, { left: 130, top: 416, size: 1010 }), { blur: dark ? 46 : 64, brightness: dark ? 0.55 : 1.08, saturate: dark ? 1.15 : 1.6 }, 1920) + panelFilm(page, top, 1920, [0.55, 0.86, 0.94]))
      + glassEdge(page, top) + page.beam(809, dark ? 0.7 : 0.8),
    copy: textBox({ left: 80, right: 40, top: 1266, height: 330 }, title(page, "cahaya", 152), { free: true }),
    css: HEAVY_WORD(dark) + glassBase(dark),
  };
}

export const CAHAYA_DRAWINGS: Partial<Record<CahayaKind, (page: CahayaPage) => CahayaDrawing>> = {
  maskot, tanggal, kronologi, duafoto, ringkasan, catatan, kutipan, rumor, duka, hottake, ulasan, tanya, daftar, reels,
  "reels-maskot": reelsMaskot,
  "daftar-isi": daftarIsi,
  "daftar-penutup": daftarPenutup,
  panorama: panoramaSampul,
  "panorama-teks": panoramaTeks,
  "panorama-tanggal": panoramaTanggal,
  "panorama-kisi": panoramaKisi,
  "panorama-linimasa": panoramaLinimasa,
  "panorama-penutup": panoramaPenutup,
};
