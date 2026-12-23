<script lang="ts">
  import type { Snippet } from "svelte";
  import { cn } from "$lib/utils.js";
  import Icon from "./Icon.svelte";

  /**
   * One part of a long page (a family of templates). On a phone it is a row that opens, so the page
   * is a short list of parts; from 768px its heading stands above it and it is always open. What is
   * folded is hidden, not removed: nothing filled in is lost.
   */
  let { title, note = "", open = $bindable(false), children }: {
    title: string;
    /** What a person needs to know without opening it: "3 dari 22 dipilih". */
    note?: string;
    open?: boolean;
    children: Snippet;
  } = $props();
  const uid = $props.id();
</script>

<section class="grid min-w-0 gap-3" aria-labelledby="{uid}-title">
  <h2 id="{uid}-title" class="text-base font-semibold">
    <button type="button" class="box-tile focus-visible:ring-ring/50 flex min-h-12 w-full items-center gap-3 py-2 text-start outline-none focus-visible:ring-[3px] md:hidden" aria-expanded={open} aria-controls="{uid}-isi" onclick={() => (open = !open)}>
      <span class="min-w-0 flex-1 truncate">{title}</span>
      {#if note}<span class="text-muted-foreground shrink-0 text-sm font-normal tabular-nums">{note}</span>{/if}
      <Icon name="chevron-down" size={16} class={cn("text-muted-foreground shrink-0 transition-transform", open && "rotate-180")} />
    </button>
    <span class="flex items-baseline gap-2 max-md:hidden">{title}{#if note}<span class="text-muted-foreground text-sm font-normal tabular-nums">{note}</span>{/if}</span>
  </h2>
  <div id="{uid}-isi" class={cn("min-w-0", !open && "max-md:hidden")}>{@render children()}</div>
</section>
