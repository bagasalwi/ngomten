<script lang="ts">
  import type { Snippet } from "svelte";

  /**
   * Page title row shared by the shadcn pages: heading, a line of context, actions. The actions sit
   * top right, level with the title, whatever the length of the description: the text gives way and
   * wraps. Only where both do not fit side by side (a phone with labelled buttons) do they go below.
   */
  let { title, description, actions }: { title: string; description?: string | Snippet; actions?: Snippet } = $props();
</script>

<header class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
  <div class="grid max-w-[74ch] min-w-0 flex-1 basis-60 gap-1 sm:basis-64">
    <h1 class="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
    {#if typeof description === "string"}
      <p class="text-muted-foreground text-sm">{description}</p>
    {:else if description}
      <div class="text-muted-foreground text-sm">{@render description()}</div>
    {/if}
  </div>
  {#if actions}<div class="flex max-w-full flex-wrap items-center gap-2">{@render actions()}</div>{/if}
</header>
