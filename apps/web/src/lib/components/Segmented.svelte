<script lang="ts">
  import { cn } from "$lib/utils.js";

  /** A one-of-many choice drawn like shadcn's TabsList: buttons with aria-pressed (the filters on a page). */
  let { items, value = $bindable(), label, class: className = "" }: { items: Array<{ value: string; label: string }>; value: string; label: string; class?: string } = $props();
</script>

<div class={cn("bg-muted text-foreground/70 inline-flex h-9 w-fit max-w-full items-center overflow-x-auto rounded-lg p-[3px]", className)} role="group" aria-label={label}>
  {#each items as item (item.value)}
    <button type="button" aria-pressed={value === item.value} onclick={() => (value = item.value)}
      class="aria-pressed:bg-background aria-pressed:text-foreground focus-visible:ring-ring/50 inline-flex h-full shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap outline-none hover:text-foreground focus-visible:ring-[3px] aria-pressed:shadow-sm">{item.label}</button>
  {/each}
</div>
