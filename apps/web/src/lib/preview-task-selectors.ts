/**
 * Which part of a design an element is, by the designs' class names and ids (innermost match wins):
 * the web editor's click-to-edit (preview-tasks.ts) and the Android preview kit (app-preview/kit.ts)
 * read the same list. No imports, so the kit can bundle it.
 */
export const TASK_SELECTORS: Array<[string, string]> = [
  [".headline,.rc-headline,.rl-title,.heading,.closing-handle,h1", "judul"],
  [".editorial-category-row,.badge,.category,.kicker", "kategori"],
  [".source,.credit,.byline,.rl-credit", "sumber"],
  [".summary,.caption,.quote,.quote-who,.facts,.fact,.subtitle,.note", "teks"],
  [".logo,.logos,.header-logo,.top-logos,.brand,.brand-row,.brand-mark,.fx-logo,.closing-logo,.rl-logos,.logo-tile", "logo"],
  [".footer,.mk-footer,.foot,.fx-footer", "footer"],
  [".media,.photo,.photos,.media-panel,.inset,.rl-media", "media"],
  // The reels designs' parts by id (reels-card.ts, music-lyrics.ts, music-layouts-html.ts, reels-designs-html.ts, highlight.ts).
  ["#music-title,#ml-title,#ml-headline,#ml-header,#ml-tategaki,#ml-pill,#rc-headline,#hl-headline", "judul"],
  ["#rq-text,#rq-quote,#rq-sub,#rq-original,#rq-mark,#rc-label-a,#rc-label-b,#rc-vs,#rc-caption,#ml-note,[data-unit]", "teks"],
  ["#music-credit,#ml-credit,#ml-credit-block,#rq-credit", "sumber"],
  ["#reels-logo,#music-logo,#ml-logo,#rd-logo,#hl-logos", "logo"],
  ["#rf-footer,#ml-footer,#hl-footer", "footer"],
  ["#reels-card,#music-card,#rf-card,#ml-player", "kartu"],
  [".reels-insert", "sisipan"],
  ["#ml-record", "media"],
];
