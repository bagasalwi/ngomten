<script lang="ts">
  import type { Snippet } from "svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import { cn } from "$lib/utils.js";
  import Icon from "./Icon.svelte";

  /**
   * A card of a long settings page. On a phone only its title and what is set now (`note`) show until
   * it is opened, so the page reads as a list of settings; from 768px it is an ordinary card. What is
   * folded is hidden, not removed: nothing filled in is lost.
   */
  let { title, description, note = "", titleId, open = $bindable(false), children, class: className = "", ...rest }: {
    title: string;
    description?: string | Snippet;
    /** What is set, in a few words: "Pilih otomatis", "2 dari 3 diubah". */
    note?: string;
    titleId?: string;
    open?: boolean;
    children: Snippet;
    class?: string;
    [attribute: `data-${string}`]: string | undefined;
  } = $props();
  const uid = $props.id();
  const id = $derived(titleId ?? `${uid}-title`);
</script>

<Card.Root role="region" aria-labelledby={id} class={cn(!open && "max-md:gap-0", className)} {...rest}>
  <Card.Header class="relative">
    <Card.Title {id} class="max-md:pe-8">{title}</Card.Title>
    {#if note}<p class={cn("text-muted-foreground text-sm md:hidden", open && "hidden")}>{note}</p>{/if}
    {#if description}<Card.Description class={cn(!open && "max-md:hidden")}>{#if typeof description === "string"}{description}{:else}{@render description()}{/if}</Card.Description>{/if}
    <!-- The whole head of the card is the button; the chevron says which way. -->
    <button type="button" class="focus-visible:ring-ring/50 absolute inset-x-2 -inset-y-2 rounded-lg outline-none focus-visible:ring-[3px] md:hidden" aria-expanded={open} aria-controls="{uid}-isi" aria-label={title} onclick={() => (open = !open)}>
      <Icon name="chevron-down" size={16} class={cn("text-muted-foreground absolute end-2 top-3.5 transition-transform", open && "rotate-180")} />
    </button>
  </Card.Header>
  <Card.Content id="{uid}-isi" class={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4", !open && "max-md:hidden")}>{@render children()}</Card.Content>
</Card.Root>
