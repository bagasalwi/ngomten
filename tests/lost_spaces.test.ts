import { expect, test } from "bun:test";
import { createRequire } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
const { parse } = createRequire(new URL("../apps/web/package.json", import.meta.url))("svelte/compiler");

/**
 * Svelte drops the space at the edge of a block or an element: `Download{:else} ZIP{/if}` reads
 * "DownloadZIP". Where a space is meant, it is written {" "} (23 Dec 2026).
 */
const BLOCKS = new Set(["IfBlock", "EachBlock", "KeyBlock"]);
const INLINE = new Set(["a", "abbr", "b", "code", "em", "i", "kbd", "mark", "small", "span", "strong", "time", "u"]);

export function lostSpaces(source: string): number[] {
  const lines: number[] = [], lineOf = (at: number) => source.slice(0, at).split("\n").length;
  const real = (nodes: any[] = []) => nodes.filter((node) => node.type !== "Comment");
  /** Does this neighbour end (or begin) with visible text that touches the block? Layout elements and components do not. */
  const touches = (node: any, side: "end" | "start"): boolean => {
    if (!node) return false;
    if (node.type === "Text") return node.data !== "" && !(side === "end" ? /\s$/ : /^\s/).test(node.data);
    if (node.type === "ExpressionTag") return node.expression.type !== "Literal" || !(side === "end" ? /\s$/ : /^\s/).test(String(node.expression.value));
    return BLOCKS.has(node.type) || (node.type === "RegularElement" && INLINE.has(node.name));
  };
  const inside = (node: any): any[] => node.type === "IfBlock" ? [node.consequent, node.alternate].filter(Boolean) : node.type === "EachBlock" ? [node.body, node.fallback].filter(Boolean) : node.fragment ? [node.fragment] : node.type === "SnippetBlock" ? [node.body] : node.type === "AwaitBlock" ? [node.pending, node.then, node.catch].filter(Boolean) : [];
  const edges = (node: any, before: any, after: any) => {
    for (const part of inside(node)) {
      const nodes = real(part.nodes), first = nodes[0], last = nodes.at(-1);
      // {:else if}: the same neighbours, one level down.
      if (node.type === "IfBlock" && nodes.length === 1 && first.type === "IfBlock" && first.elseif) { edges(first, before, after); continue; }
      // A space on the same line is meant; a line break is only how the source is laid out.
      if (first?.type === "Text" && /^[ \t]+(?=\S|$)/.test(first.data) && touches(before, "end") && (nodes.length > 1 || first.data.trim())) lines.push(lineOf(first.start));
      if (last?.type === "Text" && /(?:^|\S)[ \t]+$/.test(last.data) && touches(after, "start") && (nodes.length > 1 || last.data.trim())) lines.push(lineOf(last.end - 1));
      // {#each items as item}{item} {/each}: the items run into each other.
      else if (node.type === "EachBlock" && part === node.body && nodes.length > 1 && last?.type === "Text" && /^[ \t]+$/.test(last.data) && touches(nodes.at(-2), "end")) lines.push(lineOf(last.end - 1));
    }
  };
  const walk = (nodes: any[]) => real(nodes).forEach((node, index, all) => {
    if (BLOCKS.has(node.type) || (node.type === "RegularElement" && INLINE.has(node.name))) edges(node, all[index - 1], all[index + 1]);
    for (const part of inside(node)) walk(part.nodes);
  });
  walk(parse(source, { modern: true }).fragment.nodes);
  return [...new Set(lines)];
}

test("the check sees what Svelte drops, and leaves a written space alone", () => {
  for (const lost of ["{#if a}Download{:else}x{/if}{#if b} ZIP{/if}", "<p>Download{#if a}x{:else} ZIP{/if}</p>", "<p>a{#if x}1{:else if y} 2{/if}</p>", "<p><b>Konten</b><span> · langkah 1</span></p>", "<p>{#each names as name}<b>{name}</b> {/each}</p>", "<p>{#if a}dari {/if}{b}</p>"]) expect([lost, lostSpaces(lost).length]).toEqual([lost, 1]);
  for (const fine of ["<p>Download{#if a}x{:else}{\" ZIP\"}{/if}</p>", "<p>a {#if x}b{/if} c</p>", "<p>a\n  {#if x}\n    b\n  {/if}\n</p>", "<div>{#if a}<Icon /> teks{/if}</div>", "<p><b>a</b>{\" · \"}<span>b</span></p>"]) expect([fine, lostSpaces(fine)]).toEqual([fine, []]);
});

test("no text in the app is glued together by a dropped space", () => {
  const root = resolve("apps/web/src");
  const files = (readdirSync(root, { recursive: true }) as string[]).filter((name) => name.endsWith(".svelte"));
  expect(files.length).toBeGreaterThan(300);
  const found = files.flatMap((name) => { const source = readFileSync(resolve(root, name), "utf8"); return lostSpaces(source).map((line) => `${name}:${line} ${source.split("\n")[line - 1].trim().slice(0, 200)}`); });
  expect(found).toEqual([]);
}, 60_000);
