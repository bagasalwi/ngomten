<script lang="ts">
  import BrandMark from "./BrandMark.svelte";

  /**
   * The Ngomten logo: the mark, then the name in lower case in the serif semibold italic, as in
   * docs/brand/ngomten-logo.svg. It follows the text colour (the back cards keep their yellow and
   * orange). `mark={false}` leaves the mark out where it already stands beside the name.
   */
  let { class: className = "", mark = true }: { class?: string; mark?: boolean } = $props();
</script>

<span class="inline-flex items-center gap-[.34em] leading-none tracking-tight {className}">{#if mark}<BrandMark tight class="h-[1.05em] w-auto shrink-0" />{/if}<span class="font-wordmark font-semibold italic" aria-label="Ngomten">ngomten</span></span>
