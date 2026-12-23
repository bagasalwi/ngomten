<script lang="ts">
  import type { Snippet } from "svelte";
  import * as Empty from "$lib/components/ui/empty/index.js";
  import { cn } from "$lib/utils.js";
  import Icon from "./Icon.svelte";

  /**
   * Nothing to show, the same everywhere: an icon, one sentence, at most one button (the way on: make
   * the first one, or drop the filters). The sentence says what is missing, not how the page works.
   * `card`: a box of its own, for a page or section without a list around it; in a card or a list
   * it has none.
   */
  let { icon, text, card = false, children, class: className = "", ...rest }: {
    icon: string;
    text: string | Snippet;
    card?: boolean;
    children?: Snippet;
    class?: string;
    [attribute: `data-${string}`]: string | undefined;
  } = $props();
</script>

<Empty.Root class={cn("gap-4 px-6 py-10", card ? "box-flush rounded-xl border-solid" : "border-0", className)} {...rest}>
  <Empty.Header class="max-w-md">
    <Empty.Media variant="icon"><Icon name={icon} /></Empty.Media>
    <p class="text-sm text-pretty">{#if typeof text === "string"}{text}{:else}{@render text()}{/if}</p>
  </Empty.Header>
  {#if children}<Empty.Content class="empty:hidden">{@render children()}</Empty.Content>{/if}
</Empty.Root>
