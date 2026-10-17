<script lang="ts">
  import { cn } from "$lib/utils.js";

  /** Filters kept in the URL, drawn like shadcn's TabsList: each item is a link, the current one is marked. */
  let { items, label, class: className = "" }: { items: Array<{ href: string; label: string; active: boolean }>; label: string; class?: string } = $props();
</script>

<nav class={cn("bg-muted text-foreground/70 inline-flex h-9 w-fit max-w-full items-center overflow-x-auto rounded-lg p-[3px]", className)} aria-label={label}>
  {#each items as item (item.href)}
    <a href={item.href} aria-current={item.active ? "page" : undefined} data-active={item.active}
      class="data-active:bg-background data-active:text-foreground focus-visible:ring-ring/50 inline-flex h-full shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap text-current no-underline outline-none hover:text-foreground focus-visible:ring-[3px] data-active:shadow-sm">{item.label}</a>
  {/each}
</nav>
