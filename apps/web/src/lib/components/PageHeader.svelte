<script lang="ts">
  import type { Snippet } from "svelte";

  /** Page title row shared by the shadcn pages: heading, a line of context, actions on the right. */
  let { title, description, actions }: { title: string; description?: string | Snippet; actions?: Snippet } = $props();
</script>

<header class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
  <div class="grid min-w-0 gap-1">
    <h1 class="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
    {#if typeof description === "string"}
      <p class="text-muted-foreground text-sm">{description}</p>
    {:else if description}
      <div class="text-muted-foreground text-sm">{@render description()}</div>
    {/if}
  </div>
  {#if actions}<div class="flex flex-wrap items-center gap-2">{@render actions()}</div>{/if}
</header>
