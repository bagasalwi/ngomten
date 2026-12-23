<script lang="ts">
  import { onMount, tick, type Snippet } from "svelte";
  import * as Card from "$lib/components/ui/card/index.js";
  import { cn } from "$lib/utils.js";
  import Icon from "./Icon.svelte";
  import StatusBadge, { type StatusTone } from "./StatusBadge.svelte";

  /**
   * A card of a long settings page. On a phone only its title and what is set now show until it is
   * opened, so the page reads as a list of settings; from 768px it is an ordinary card. What is
   * folded is hidden, not removed: nothing filled in is lost. A link to something inside it
   * ("/settings#ai-web-search") opens it.
   */
  let { title, description, status, note = "", tone, titleId, open = $bindable(false), flush = false, actions, footer, children, class: className = "", ...rest }: {
    title: string;
    description?: string | Snippet;
    /** How it stands ("Email aktif"): a pill at the right of the title, on a phone the line under it. */
    status?: { tone?: StatusTone; label: string };
    /** Phones only, what is set in a few words: "Pilih otomatis", "2 dari 3 diubah". */
    note?: string | Snippet;
    /** A dot before `note`, for what is missing ("Belum ada"). */
    tone?: StatusTone;
    titleId?: string;
    open?: boolean;
    /** The rows run edge to edge and bring their own `px-(--card-spacing)`. */
    flush?: boolean;
    /** Buttons at the right of the title; on a phone under the description, once open. */
    actions?: Snippet;
    /** A `Card.Footer` of its own (save buttons). */
    footer?: Snippet;
    children: Snippet;
    class?: string;
    [attribute: `data-${string}`]: string | undefined;
  } = $props();
  const uid = $props.id();
  const id = $derived(titleId ?? `${uid}-title`);
  const folded = $derived(!open && "max-md:hidden");
  let root = $state<HTMLElement | null>(null);

  function openForLink() {
    const target = location.hash.length > 1 ? root?.querySelector(`#${CSS.escape(location.hash.slice(1))}`) : null;
    if (!target || open) return;
    // Folded, the browser had nothing to scroll to; on a computer it already went there.
    const hidden = !target.getClientRects().length;
    open = true;
    if (hidden) void tick().then(() => target.scrollIntoView());
  }
  onMount(openForLink);

  /** The pill without its outline: the line under a title on a phone. */
  const line = "max-w-full max-md:text-muted-foreground max-md:h-auto max-md:justify-start max-md:border-0 max-md:p-0 max-md:text-sm max-md:whitespace-normal";
</script>

<svelte:window onhashchange={openForLink} />

<Card.Root bind:ref={root} role="region" aria-labelledby={id} class={cn(flush && "gap-0 py-0", !open && "max-md:gap-0", className)} {...rest}>
  <Card.Header class={cn("gap-3 has-data-[slot=card-description]:grid-rows-none md:gap-x-4 md:gap-y-1", (status || actions) && "md:grid-cols-[minmax(0,1fr)_fit-content(60%)] md:items-center", flush && "py-4 md:border-b", flush && open && "max-md:border-b")}>
    <!-- On a phone one button; from 768px title and buttons on one line, the description below at full width. -->
    <div class="relative grid min-w-0 gap-1 md:contents">
      <Card.Title {id} role="heading" aria-level={2} class="scroll-mt-20 max-md:pe-8 md:scroll-mt-10">{title}</Card.Title>
      {#if status}
        <StatusBadge {...status} class={cn(line, "md:col-start-2 md:row-start-1 md:justify-self-end")} />
      {:else if note && tone && typeof note === "string"}
        <StatusBadge {tone} label={note} class={cn(line, "md:hidden", open && "hidden")} />
      {:else if note}
        <p class={cn("text-muted-foreground text-sm md:hidden", open && "hidden")}>{#if typeof note === "string"}{note}{:else}{@render note()}{/if}</p>
      {/if}
      {#if description}<Card.Description class={cn("md:col-span-full md:row-start-2", folded)}>{#if typeof description === "string"}{description}{:else}{@render description()}{/if}</Card.Description>{/if}
      <!-- The whole head of the card folds it; the chevron says which way. -->
      <button type="button" class="focus-visible:ring-ring/50 absolute -inset-2 rounded-lg outline-none focus-visible:ring-[3px] md:hidden" aria-expanded={open} aria-controls="{uid}-isi" aria-label={title} onclick={() => (open = !open)}>
        <Icon name="chevron-down" size={16} class={cn("text-muted-foreground absolute end-2 top-3.5 transition-transform", open && "rotate-180")} />
      </button>
    </div>
    {#if actions}<div class={cn("flex flex-wrap items-center gap-2 md:col-start-2 md:row-start-1 md:justify-end", folded)}>{@render actions()}</div>{/if}
  </Card.Header>
  {#if flush}
    <div id="{uid}-isi" class={cn("min-w-0", folded)}>{@render children()}</div>
  {:else}
    <Card.Content id="{uid}-isi" class={cn("grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4", folded)}>{@render children()}</Card.Content>
  {/if}
  {#if footer}<div class={cn("contents", folded)}>{@render footer()}</div>{/if}
</Card.Root>
