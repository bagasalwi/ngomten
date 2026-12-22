import { escapeEditorialText as esc } from "./editorial-designs";
import { creditLine, splitDate } from "./cahaya-templates";
import { ARCADE_ROWS, litSegments, type ArcadeKind } from "./arcade-templates";
import { t, u } from "./light-effects";
import { CURSOR, INK, arrow, dissolveInto, footLine, gridPaper, label, mascotImage, panel, photoBox, pixelBorder, progress, segments, textBox, title, type ArcadeDrawing, type ArcadeScreen } from "./arcade-parts";

/**
 * The Arcade family's screens next to the dialog box (arcade.ts): a release screen, a duel, a report
 * of stats, a boss, a question, a menu, the Stage carousel and the Reels covers. Numbers are the
 * design's, px of a 1080-wide page.
 */
const SHADE = `<div class="redup" aria-hidden="true"></div>`;
const PINK = "#FF9ECF";
const ORANGE = "#FF8A3D";
const BLUE = "#9EC5FF";
const YELLOW = "238,255,51";
const has = (html: string) => Boolean(html.trim());
/** A box the bars sit in. */
const frame = (inner: string, mirrored = false) => `<div class="bingkai"${mirrored ? ` style="transform:scaleX(-1)"` : ""}>${inner}</div>`;
const missing = (screen: ArcadeScreen, text: string, left: number, top: number) => (screen.slots.on ? `<p class="kosong" style="left:${u(left)};top:${u(top)}">${text}</p>` : "");

function rilis(screen: ArcadeScreen): ArcadeDrawing {
  const date = splitDate(screen.summary), chips = screen.rows(ARCADE_ROWS.rilis!.max);
  return {
    layers: photoBox(screen, { top: 0, height: 960 }) + SHADE + dissolveInto("pendek", 600),
    copy: (has(screen.headline) ? label(screen.headline, { left: 88, top: 800 }, "#EEFF33", "hl headline") : "")
      + textBox({ left: 80, right: 60, top: 904, height: 290 }, 410.67, `<p class="hari sm summary">${esc(date.day)}</p>`)
      + (chips.length ? textBox({ left: 88, width: date.year ? 690 : 904, top: 1240, height: 72 }, 0, `<div class="cip">${chips.map((chip) => `<span>${esc(chip.label)}</span>`).join("")}</div>`, "kotak--lega") : "")
      + (date.year ? `<p class="tahun">${esc(date.year)}</p>` : "")
      + footLine(screen.badge, creditLine(screen.source)),
    css: `.hari{font-size:${t(410.67)};line-height:.62;white-space:nowrap}
  .cip{display:flex;gap:${t(32)};width:max-content}
  .cip span{display:flex;align-items:center;height:${t(64)};padding:0 ${t(20)};background:#0C0D0D;${pixelBorder("#FFFFFA")};font-size:${t(56)};line-height:1;white-space:nowrap}
  .tahun{position:absolute;right:${u(80)};top:${u(1236)};font-size:${u(112)};line-height:.74;color:#EEFF33}
  .label .hl{font-size:${t(56)};line-height:${u(56)}}`,
  };
}

function versus(screen: ArcadeScreen): ArcadeDrawing {
  const [left, right] = screen.rows(2);
  const side = (row: { value: string; label: string } | undefined, at: number, color: string, mirrored: boolean) => (row
    ? textBox({ left: at, width: 408, top: 880, height: 62 }, 74.67, `<p class="duel" style="text-align:${mirrored ? "right" : "left"}">${esc(row.label)}</p>`)
      + `<div class="teks bilah" style="left:${u(at)};top:${u(955.26)}">${frame(segments(12, litSegments(row.value, 12), { width: 392, height: 32, gap: 4 }, color), mirrored)}</div>`
    : "");
  const steps = [[552, 0], [552, 240], [528, 240], [528, 480], [504, 480], [504, 720], [480, 720], [480, 1000]].map(([x, y]) => `${u(x)} ${u(y)}`).join(",");
  return {
    layers: photoBox(screen, { left: 460, top: 0, width: 640, height: 1000, position: [46, 40], hint: `left:${u(110)};right:${u(40)};top:${u(190)};height:${u(360)}` }, screen.photos.second)
      + `<div class="kiri" style="clip-path:polygon(0 0,${steps},0 ${u(1000)})">${photoBox(screen, { left: -100, top: 0, width: 750, height: 1000, hint: `left:${u(120)};right:${u(170)};top:${u(190)};height:${u(360)}` })}</div>`
      + SHADE + dissolveInto("tinggi", 400),
    copy: side(left, 88, "#EEFF33", false) + side(right, 584, ORANGE, true)
      + `<p class="vs" aria-hidden="true">VS</p>`
      + textBox({ left: 80, right: 80, top: 1092, height: 240 }, 112, title(screen, 112), "tengah")
      + footLine(screen.badge, creditLine(screen.source)),
    css: `.kiri{position:absolute;left:0;top:0;width:100%;height:${u(1000)};pointer-events:none}.kiri>*{pointer-events:auto}
  .duel{font-size:${t(74.67)};line-height:.74;white-space:nowrap}
  .bilah{position:absolute}
  .vs{position:absolute;left:0;width:100%;top:${u(560)};text-align:center;font-size:${u(448)};line-height:.74;color:#EEFF33;text-shadow:0 ${u(12)} 0 #0C0D0D,${u(12)} 0 0 #0C0D0D,${u(-12)} 0 0 #0C0D0D,0 ${u(-12)} 0 #0C0D0D;pointer-events:none}`,
  };
}

function ulasan(screen: ArcadeScreen): ArcadeDrawing {
  const rows = screen.rows(ARCADE_ROWS.ulasan!.max);
  const note = screen.badge || (screen.brand?.name ? `Skor versi ${screen.brand.name}` : "");
  return {
    layers: photoBox(screen, { top: 0, height: 810 }) + SHADE + dissolveInto("pendek", 440),
    copy: textBox({ left: 80, width: screen.number ? 600 : 920, top: 716, height: 176 }, 93.33, title(screen, 93.33) + (screen.summary ? `<p class="putusan sm summary">${esc(screen.summary)}</p>` : ""))
      + (screen.number ? textBox({ left: 610, right: 80, top: 684, height: 190 }, 298.67, `<p class="skor">${esc(screen.number)}</p>`) : missing(screen, "Isi skornya<br>di panel Teks", 700, 740))
      + (rows.length ? panel({ left: 88, top: 920, width: 904, height: 88 + 72 * rows.length })
        + `<div class="teks nilai" style="left:${u(136)};top:${u(960)}">${rows.map((row) => `<div><span class="nilai__nama" data-fit data-steps="1,.8571,.7143,.5714,.4286"><span>${esc(row.label)}</span></span>${segments(10, row.value ? litSegments(row.value, 10, 10) : 0, { width: 480, height: 32, gap: 6 }, PINK)}<b>${esc(row.value || "–")}</b></div>`).join("")}</div>` : "")
      + footLine(note, creditLine(screen.source)),
    css: `.putusan{margin-top:${u(20)};max-width:${u(520)};font-family:'Archivo Flex','Arial Narrow',Arial,sans-serif;font-weight:500;font-size:${t(32)};line-height:1.25}
  .skor{font-size:${t(298.67)};line-height:.6;color:#EEFF33;text-align:right;white-space:nowrap}
  .nilai{position:absolute;width:${u(808)}}
  .nilai>div{display:flex;align-items:center;gap:${u(28)};height:${u(72)};font-size:${u(65.33)};line-height:1}
  .nilai__nama{flex:1;min-width:0;height:${u(66)};overflow:hidden;white-space:nowrap}.nilai__nama>span{display:inline-block;font-size:${t(65.33)}}
  .nilai b{flex:none;width:${u(52)};font-weight:400;text-align:right}`,
  };
}

function hottake(screen: ArcadeScreen): ArcadeDrawing {
  const [yes, no] = screen.rows(2).map((row) => row.label);
  const lit = screen.number ? litSegments(screen.number, 24) : 3;
  return {
    layers: photoBox(screen, { top: 0, height: 1440, hint: `left:0;right:0;top:${u(420)};height:${u(300)}` }) + `<div class="lapis" aria-hidden="true"></div>` + SHADE + dissolveInto("tinggi", 700),
    copy: textBox({ left: 88, width: 904, top: 232, height: 62 }, 74.67, `<div class="bos"><span class="sm summary">${esc(screen.summary)}</span><span style="color:${ORANGE}">${esc(screen.extra)}</span></div>`)
      + `<div class="teks bilah" style="left:${u(88)};top:${u(307.26)}">${frame(segments(24, lit, { width: 888, height: 40, gap: 4 }, ORANGE))}</div>`
      + textBox({ left: 80, right: 40, top: 740, height: 470 }, 205.33, title(screen, 205.33, 0.7))
      + textBox({ left: 80, right: 60, top: 1252, height: 70 }, 93.33, `<div class="pilih">${CURSOR}<span>${esc(yes || "Setuju")}</span><span class="pilih__lain">${esc(no || "Nggak")}</span></div>`)
      + footLine(screen.badge || "Tulis pilihanmu di komentar", creditLine(screen.source)),
    css: `.lapis{position:absolute;inset:0;background:rgba(${INK},.3);pointer-events:none}
  .bos{display:flex;justify-content:space-between;gap:${u(24)};font-size:${t(74.67)};line-height:.74;white-space:nowrap}
  .bilah{position:absolute}
  .pilih{display:flex;align-items:center;gap:${u(24)};width:max-content;font-size:${t(93.33)};line-height:.74;white-space:nowrap}
  .pilih__lain{margin-left:${u(96)};opacity:.6}`,
  };
}

function tanya(screen: ArcadeScreen): ArcadeDrawing {
  return {
    layers: gridPaper({ color: "140,235,208", alpha: 0.2, top: 300, height: 1140 }) + mascotImage(screen.mascot("pikir"), { left: 376, top: 560, size: 620 }),
    copy: textBox({ left: 80, right: 60, top: 248, height: 390 }, 130.67, (screen.summary ? `<p class="penanya sm summary">${esc(screen.summary)}</p>` : "") + title(screen, 130.67))
      + panel({ left: 72, top: 1120, width: 936, height: 192 })
      + textBox({ left: 120, width: 780, top: 1188, height: 100 }, 121.33, `<p class="jawab src source">${esc(screen.source || "Geser, aku jawab.")}</p>`)
      + label(esc(screen.mascotName), { left: 112, top: 1088 }, screen.tile, "nama--maskot") + arrow(920, 1250, screen.tile),
    css: `.penanya{margin-bottom:${u(28)};font-family:'Archivo Flex','Arial Narrow',Arial,sans-serif;font-weight:500;font-size:${u(34)};line-height:1.2}
  .jawab{font-size:${t(121.33)};line-height:.74;white-space:nowrap}`,
  };
}

function polling(screen: ArcadeScreen): ArcadeDrawing {
  const rows = screen.rows(ARCADE_ROWS.polling!.max);
  return {
    layers: photoBox(screen, { top: 0, height: 1000, position: [50, 60], hint: `left:0;right:0;top:${u(150)};height:${u(330)}` }) + SHADE + dissolveInto("tinggi", 360),
    copy: textBox({ left: 80, right: 60, top: 500, height: 260 }, 168, title(screen, 168))
      + panel({ left: 88, top: 792, width: 904, height: rows.length ? 32 + 120 * rows.length : 152 })
      + (rows.length ? `<div class="teks menu">${rows.map((row, i) => `<div>${i ? `<i></i>` : CURSOR}<span class="menu__nama${i ? "" : " menu__nama--aktif"}" data-fit data-steps="${"1,.8333,.6667,.5,.4167"}"><span>${i + 1}. ${esc(row.label)}</span></span>${row.value ? `<small>${esc(row.value)}</small>` : ""}</div>`).join("")}</div>` : missing(screen, "Isi pilihannya di panel Teks", 180, 830))
      + footLine(screen.badge || "Tulis nomornya di komentar", creditLine(screen.source)),
    css: `.menu{position:absolute;left:${u(136)};top:${u(808)};width:${u(808)}}
  .menu>div{display:flex;align-items:center;gap:${u(28)};height:${u(120)}}.menu i{flex:none;width:${u(32)}}.menu svg{flex:none}
  .menu__nama{flex:1;min-width:0;height:${u(113)};overflow:hidden;font-size:${u(112)};line-height:1;white-space:nowrap;display:flex;align-items:center}.menu__nama>span{font-size:${t(112)}}.menu__nama--aktif{color:#EEFF33}
  .menu small{flex:none;max-width:${u(260)};font-family:'Archivo Flex','Arial Narrow',Arial,sans-serif;font-weight:500;font-size:${u(32)};line-height:normal;text-align:right}`,
  };
}

// --- Stage: a carousel as levels ----------------------------------------------------------------------
function stage(screen: ArcadeScreen): ArcadeDrawing {
  return {
    layers: photoBox(screen, { top: 0, height: 1440 }) + SHADE + dissolveInto("tinggi", 300),
    copy: textBox({ left: 80, right: 40, top: 700, height: 526 }, 177.33, title(screen, 177.33))
      + `<div class="teks pilih">${CURSOR}<span class="sm summary">${esc(screen.summary || "Geser untuk mulai")}</span></div>` + progress(screen),
    css: `.pilih{position:absolute;left:${u(80)};top:${u(1240)};display:flex;align-items:center;gap:${u(24)};font-size:${u(84)};line-height:.74;color:#EEFF33;white-space:nowrap}`,
  };
}
const corner = (text: string) => `<div class="pojok" style="color:${BLUE}">${esc(text)}</div>`;
function stageLevel(screen: ArcadeScreen): ArcadeDrawing {
  return {
    tag: corner(`Level ${screen.number || Math.max(1, screen.itemNumber)}`),
    layers: photoBox(screen, { top: 0, height: 980 }) + SHADE + dissolveInto("tinggi", 500),
    copy: panel({ left: 72, top: 796, width: 936, height: 484 })
      + textBox({ left: 120, width: 840, top: 852, height: screen.source ? 356 : 400 }, 130.67, title(screen, 130.67) + (screen.summary ? `<p class="isi-level sm summary">${esc(screen.summary)}</p>` : ""))
      + (screen.source ? `<p class="sumber src source" style="left:${u(120)};bottom:${u(192)};width:${u(840)}">${esc(creditLine(screen.source))}</p>` : "") + progress(screen),
    css: `.isi-level{margin-top:${t(36)};font-family:'Archivo Flex','Arial Narrow',Arial,sans-serif;font-weight:500;font-size:${t(38)};line-height:1.3;white-space:pre-line}`,
  };
}
function stageData(screen: ArcadeScreen): ArcadeDrawing {
  const share = /^\s*(\d+(?:[.,]\d+)?)\s*%\s*$/.exec(screen.number)?.[1];
  const lit = share === undefined ? null : litSegments(share, 100);
  const squares = lit === null ? "" : `<div class="seratus teks" data-isi="${lit}/100">${Array.from({ length: 100 }, (_, i) => `<i${i < lit ? ` class="nyala"` : ""}></i>`).join("")}</div>`;
  return {
    tag: corner("Data"),
    layers: gridPaper(),
    copy: textBox({ left: 80, right: 60, top: 236, height: 180 }, 112, title(screen, 112))
      + (screen.number ? textBox({ left: 80, width: squares ? 410 : 920, top: 492, height: 300 }, 448, `<p class="besar">${esc(screen.number)}</p>`) : missing(screen, "Isi angkanya di panel Teks", 80, 560))
      + squares
      + (screen.summary ? textBox({ left: 80, right: 80, top: 1000, height: 170 }, 0, `<p class="keterangan sm summary">${esc(screen.summary)}</p>`) : "")
      + (screen.source ? `<p class="sumber src source" style="left:${u(80)};top:${u(1180)};width:${u(920)}">${esc(creditLine(screen.source))}</p>` : "") + progress(screen),
    css: `.besar{font-size:${t(448)};line-height:.62;color:#EEFF33;white-space:nowrap}
  .seratus{position:absolute;left:${u(520)};top:${u(436)};width:${u(480)};height:${u(480)};display:grid;grid-template-columns:repeat(10,1fr);grid-template-rows:repeat(10,1fr);gap:${u(8)}}
  .seratus i{background:rgba(255,255,250,.16)}.seratus .nyala{background:#EEFF33}
  .keterangan{font-family:'Archivo Flex','Arial Narrow',Arial,sans-serif;font-weight:500;font-size:${t(42)};line-height:1.3;white-space:pre-line}`,
  };
}
function stagePenutup(screen: ArcadeScreen): ArcadeDrawing {
  const accounts = (screen.summary || screen.brand?.instagram || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 2);
  const heading = has(screen.headline) ? title(screen, 354.67, 0.62) : `<h1 class="hl headline" style="font-size:${t(354.67)};line-height:.62">Lanjut?</h1>`;
  return {
    tag: "",
    layers: gridPaper({ color: YELLOW, alpha: 0.16, top: 300, height: 1140 }) + mascotImage(screen.mascot("sapa"), { left: 444, top: 430, size: 560 }),
    copy: textBox({ left: 80, right: 60, top: 256, height: 232 }, 354.67, heading)
      + (accounts.length ? panel({ left: 72, top: 956, width: 936, height: accounts.length > 1 ? 316 : 220 })
        + textBox({ left: 120, width: 860, top: 1040, height: accounts.length > 1 ? 210 : 100 }, 102.67, `<div class="ikuti sm summary">${accounts.map((line, i) => `<p${i ? "" : ` class="ikuti__satu"`}>${i ? `<i></i>` : CURSOR}<span>${line.startsWith("@") ? "Follow " : ""}${esc(line)}</span></p>`).join("")}</div>`)
        + label(esc(screen.mascotName), { left: 112, top: 924 }, "#EEFF33", "nama--maskot") : "")
      + (screen.source ? `<p class="sumber src source" style="left:${u(80)};top:${u(1310)};width:${u(920)}">${esc(screen.source)}</p>` : "") + progress(screen),
    css: `.ikuti p{display:flex;align-items:center;gap:${u(28)};font-size:${t(102.67)};line-height:.74;white-space:nowrap}.ikuti p+p{margin-top:${t(44)}}.ikuti i{flex:none;width:${u(32)}}.ikuti svg{flex:none}.ikuti__satu{color:#EEFF33}`,
  };
}

// --- Reels covers, 1080 × 1920 ------------------------------------------------------------------------
function reels(screen: ArcadeScreen): ArcadeDrawing {
  return {
    reels: true,
    layers: photoBox(screen, { top: 0, height: 1920, hint: `left:0;right:0;top:${u(420)};height:${u(300)}` })
      + `<div class="redup" aria-hidden="true" style="height:${u(620)};background:linear-gradient(180deg,rgba(${INK},.55) 0%,rgba(${INK},0) 100%)"></div>` + dissolveInto("tinggi", 520, 1920),
    copy: textBox({ left: 60, right: 60, top: 960, height: 500 }, 168, title(screen, 168), "tengah")
      + `<div class="teks mulai">${CURSOR}<span class="sm summary">${esc(screen.summary || "Mulai")}</span></div>`,
    css: `.mulai{position:absolute;left:0;width:100%;top:${u(1492)};display:flex;justify-content:center;align-items:center;gap:${u(24)};font-size:${u(93.33)};line-height:.74;color:#EEFF33;white-space:nowrap}`,
  };
}
function reelsMaskot(screen: ArcadeScreen): ArcadeDrawing {
  return {
    reels: true,
    layers: gridPaper({ color: YELLOW, alpha: 0.18, top: 420, height: 1500 }) + mascotImage(screen.mascot("tunjuk"), { left: 130, top: 430, size: 820 }),
    copy: panel({ left: 64, top: 1144, width: 952, height: 360 })
      + textBox({ left: 112, width: 856, top: 1216, height: 250 }, 158.67, title(screen, 158.67))
      + label(esc(screen.mascotName), { left: 104, top: 1112 }, "#EEFF33", "nama--maskot") + arrow(920, 1440),
  };
}

export const ARCADE_DRAWINGS: Partial<Record<ArcadeKind, (screen: ArcadeScreen) => ArcadeDrawing>> = {
  rilis, versus, ulasan, hottake, tanya, polling, stage, reels,
  "stage-level": stageLevel,
  "stage-data": stageData,
  "stage-penutup": stagePenutup,
  "reels-maskot": reelsMaskot,
};
