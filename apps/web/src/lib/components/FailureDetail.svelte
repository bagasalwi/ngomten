<script lang="ts">
  /** The server's own words about a failure, folded: useful to report, not needed to go on. */
  let { detail }: { detail: string | null } = $props();
</script>

{#if detail}
  <details class="text-muted-foreground text-xs" data-testid="failure-detail">
    <summary class="hover:text-foreground w-fit cursor-pointer py-1">Detail teknis</summary>
    <p class="bg-muted/60 rounded-md p-2 font-mono [overflow-wrap:anywhere]">{detail}</p>
  </details>
{/if}
