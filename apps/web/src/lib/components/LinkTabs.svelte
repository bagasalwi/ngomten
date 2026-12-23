<script lang="ts">
  import { cn } from "$lib/utils.js";

  /**
   * Filters kept in the URL, drawn like shadcn's TabsList: each item is a link, the current one is
   * marked. With a `count` the number stands beside the label (phones leave it out); `fill` gives
   * every item an equal share of the width on a phone.
   */
  let { items, label, unit = "", fill = false, class: className = "" }: {
    items: Array<{ href: string; label: string; active: boolean; count?: number }>;
    label: string;
    /** What is counted, for a screen reader: "Draft, 18 konten". */
    unit?: string;
    fill?: boolean;
    class?: string;
  } = $props();
</script>

<nav class={cn("bg-muted text-muted-foreground inline-flex h-9 w-fit max-w-full items-center overflow-x-auto rounded-lg p-[3px]", fill && "max-md:flex max-md:w-full", className)} aria-label={label}>
  {#each items as item (item.href)}
    <a href={item.href} aria-current={item.active ? "page" : undefined} data-active={item.active} data-sveltekit-noscroll data-sveltekit-keepfocus
      aria-label={item.count === undefined ? undefined : `${item.label}, ${item.count}${unit ? ` ${unit}` : ""}`}
      class={cn("data-active:bg-background data-active:text-foreground focus-visible:ring-ring/50 inline-flex h-full shrink-0 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap text-current no-underline outline-none hover:text-foreground focus-visible:ring-[3px] data-active:shadow-sm", fill && "max-md:flex-1 max-md:px-1.5", item.count !== undefined && "md:px-2.5")}>
      {item.label}{#if item.count !== undefined}<span class="text-xs tabular-nums max-md:hidden">{item.count}</span>{/if}
    </a>
  {/each}
</nav>
