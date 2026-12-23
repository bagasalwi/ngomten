<script lang="ts">
  /**
   * Its content only while it is near the screen; an empty place of the same size otherwise. For
   * pages with many live previews: each is a document of its own (fonts, pictures, layout), and
   * drawing all of them at once keeps a phone blank for seconds. The size must come from outside
   * (`style:aspect-ratio`, a fixed height), so nothing jumps when the content arrives.
   */
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { inView } from "$lib/in-view";
  import { cn } from "$lib/utils.js";

  let { children, margin = "600px 0px", class: className, ...rest }: HTMLAttributes<HTMLSpanElement> & {
    children: Snippet;
    /** How far outside the view the content already counts as near (IntersectionObserver rootMargin). */
    margin?: string;
  } = $props();
  let near = $state(false);
</script>

<span {...rest} class={cn("block overflow-hidden", className, !near && "bg-background/60")} use:inView={{ onChange: (visible) => (near = visible), margin }}>
  {#if near}{@render children()}{/if}
</span>
