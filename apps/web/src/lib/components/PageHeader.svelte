<script lang="ts">
  import type { Snippet } from "svelte";
  import BackLink from "./BackLink.svelte";
  import { usePageArea } from "$lib/page-area";
  import { cn } from "$lib/utils.js";

  /**
   * Page title row shared by the shadcn pages: heading, a line of context, actions. The actions sit
   * top right, level with the title, whatever the length of the description: the text gives way and
   * wraps. Only where both do not fit side by side (a phone with labelled buttons) do they go below.
   * `listFirst`: a page you open for its list. On a phone the description is for screen readers only
   * and the actions stay beside the title, so the first item is on the screen right away.
   * `back`: a page inside another one says so above its title. A tab of Pengaturan workspace or Admin
   * aplikasi has its name in the tabs already; there the row starts with the description.
   */
  let { title, description, actions, listFirst = false, back }: {
    title: string; description?: string | Snippet; actions?: Snippet; listFirst?: boolean; back?: { href: string; label: string };
  } = $props();
  const area = usePageArea();
  const tab = $derived(area() !== null);
</script>

<header class="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
  <div class={cn("grid max-w-[74ch] min-w-0 flex-1 gap-1", listFirst ? "basis-32 md:basis-64" : "basis-60 sm:basis-64")}>
    {#if back}<BackLink {...back} class="mb-0.5" />{/if}
    <svelte:element this={tab ? "h2" : "h1"} class={tab ? "sr-only" : "text-2xl font-semibold tracking-tight text-balance"}>{title}</svelte:element>
    {#if typeof description === "string"}
      <p class={cn("text-muted-foreground text-sm", listFirst && "max-md:sr-only")}>{description}</p>
    {:else if description}
      <div class={cn("text-muted-foreground text-sm", listFirst && "max-md:sr-only")}>{@render description()}</div>
    {/if}
  </div>
  {#if actions}<div class="flex max-w-full flex-wrap items-center gap-2">{@render actions()}</div>{/if}
</header>
