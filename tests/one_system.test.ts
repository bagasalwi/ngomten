import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { Glob } from "bun";

/**
 * Step 4 of the front-end audit (docs/audit-frontend-2026-12-23.md), kept true: one set of boxes, one
 * switch, black for the main button, one word for each thing. A new screen that draws its own box or
 * brings back a word fails here, with the line.
 */
const SRC = `${import.meta.dir}/../apps/web/src`;
const files = [...new Glob("{routes,lib}/**/*.{svelte,ts}").scanSync(SRC)].filter((file) => !/\.d\.ts$|components\/ui\/|^lib\/(server|assets)\//.test(file)).sort();
const read = (file: string) => readFileSync(`${SRC}/${file}`, "utf8");
/** Comments out, line numbers kept. */
const code = (file: string) => read(file).replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/[^\n]*/g, (comment) => comment.replace(/[^\n]/g, " "));
const lines = (pattern: RegExp, list: string[], of = code) => list.flatMap((file) => of(file).split("\n").flatMap((line, index) => (pattern.test(line) ? [`${relative(SRC, `${SRC}/${file}`)}:${index + 1} ${line.trim().slice(0, 140)}`] : [])));
/** Pages people see before they are inside, and what a visitor or a phone's share sheet sees. */
const GUEST = /^routes\/(login|lupa-password|atur-password|amankan-akun|b|landing|panduan)\b|shell\/(GuestShell|Wordmark)/;
const inside = files.filter((file) => file.endsWith(".svelte") && !GUEST.test(file));

test("boxes come from Card, Alert and the box- classes, not from a border and a corner put together by hand", () => {
  // Allowed by hand: a dashed place to drop something, what floats (a blur, a large shadow, a bar for what is selected), a frame around a picture.
  const byHand = (classes: string) => /(?<![\w-])border(?![\w-])/.test(classes) && /(?<![\w-])rounded-(?:lg|xl|2xl)(?![\w-])/.test(classes) && /(?<![\w:-])p[xy]?-\d/.test(classes)
    && !/border-dashed|backdrop-blur|shadow-lg|bg-white|bg-background\/9|bg-muted\/60|white\/10/.test(classes);
  expect(inside.flatMap((file) => code(file).split("\n").flatMap((line, index) => [...line.matchAll(/"([^"]*)"|`([^`]*)`|'([^']*)'/g)].map((match) => match[1] ?? match[2] ?? match[3]).filter(byHand).map((classes) => `${file}:${index + 1} ${classes.slice(0, 120)}`)))).toEqual([]);
});

test("one switch: the tray is drawn by Segmented, LinkTabs, Tabs and .seg only", () => {
  expect(lines(/bg-muted[^"']*p-\[3px\]/, files.filter((file) => !/components\/(Segmented|LinkTabs)\.svelte$/.test(file)))).toEqual([]);
});

test("black is the main button: nothing turns black because it is selected, and no label is", () => {
  expect(lines(/aria-(?:checked|pressed|selected):bg-(?:primary|foreground)|data-active:bg-(?:primary|foreground)|\? "default" : "(?:outline|secondary)"\} aria-pressed|\? "bg-(?:primary|foreground) text-/, inside)).toEqual([]);
  expect(lines(/<Badge>|<Badge variant="default"|label: [^}]*variant: "default"/, inside)).toEqual([]);
});

test("the serif inside the app is the dashboard's greeting alone", () => {
  expect(lines(/font-serif/, inside).map((line) => line.split(" ")[0].replace(/:\d+$/, ""))).toEqual(["lib/components/CarouselEditor.svelte", "routes/dashboard/+page.svelte"]);
});

test("the sparkle means AI", () => {
  const guides = lines(/(?:name=|icon: )"sparkles"/, inside).filter((line) => /Panduan|panduan|Siapkan|Mulai|Kaca/.test(line));
  expect(guides).toEqual([]);
});

/** What a person reads: text between tags, and quoted strings with a space or a capital in them. */
function texts(file: string): Array<{ line: number; text: string }> {
  const found: Array<{ line: number; text: string }> = [];
  code(file).split("\n").forEach((line, index) => {
    const parts = [...line.matchAll(/>([^<>{}]+)</g), ...line.matchAll(/\}([^<>{}"`]+)[<{]/g), ...line.matchAll(/"([^"]*)"/g), ...line.matchAll(/`([^`]*)`/g)].map((match) => match[1].replace(/\$\{[^}]*\}/g, "…"));
    for (const text of parts) if (/[A-Za-z]/.test(text) && !/^[\w./:@$#=?&%-]+$/.test(text.trim()) && !/class|=>|\brounded-|\bflex\b/.test(text)) found.push({ line: index + 1, text });
  });
  return found;
}
const said = (word: RegExp, except: RegExp = /$^/) => files.flatMap((file) => texts(file).filter(({ text }) => word.test(text) && !except.test(text)).map(({ line, text }) => `${file}:${line} ${text.trim().slice(0, 120)}`));

test("one word for each thing", () => {
  expect(said(/\b[Uu]nduh(?:an)?\b|\b(?:di|meng)unduh\b/)).toEqual([]);
  // The design's own line for readers ("Tahukah kamu?") and the AI's prompts are not the app speaking.
  expect(said(/\b[Kk]amu\b/, /Tahukah [Kk]amu|^Tes koneksi sistem/)).toEqual([]);
  expect(said(/\b[Aa]ntrian\b/)).toEqual([]);
  expect(said(/\b(?:[Oo]utput)\b(?! folder)/, /not found|does not|changed while|output folders|^\s*,|output-|no-output|[?&]output=|^\s*output:|\(output,/)).toEqual([]);
  expect(said(/\bSingle image\b|\bGenerate lirik\b|\bdi Content\b|\bke Content\b/)).toEqual([]);
});

test("nobody is asked to type the bold marks", () => {
  expect(said(/\*\*kata\*\*|dua bintang/).filter((line) => !line.startsWith("lib/components/builder/"))).toEqual([]);
});

test("a link into a settings page names a part that is there (a folded card opens for it)", () => {
  const all = files.map((file) => code(file)).join("\n") + [...new Glob("lib/server/**/*.ts").scanSync(SRC)].map(code).join("\n");
  const links = [...all.matchAll(/"\/(?:settings|brand|caption-profiles)(?:\?[\w=&]+)?#([\w-]+)"/g)].map((match) => match[1]);
  // Status sistem, the dashboard's first steps and the editors lead to the card itself, not to the top of a long page.
  expect(links.length).toBeGreaterThan(8);
  expect([...new Set(links)].filter((id) => !new RegExp(`(?:\\bid|titleId)="${id}"`).test(all))).toEqual([]);
  expect(lines(/href: "\/settings"/, ["lib/server/system-status.ts", "routes/dashboard/+page.svelte"])).toEqual([]);
});
