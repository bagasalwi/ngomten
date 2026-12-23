<script lang="ts">
  import StatusBadge from "$lib/components/StatusBadge.svelte";
  import { cn } from "$lib/utils.js";
  import { publicationBadge, summarizeRows, type PublicationRowLike } from "$lib/publication-summary";

  /**
   * Where this output stands on social media, under the editor's title: "Tayang di Facebook,
   * Instagram", "Terjadwal 19.00 · Instagram". Nothing without a publication. A tap
   * opens Tandai sudah diposting (what is recorded, change or remove a mark).
   */
  let { publications = [], onclick, class: className = "" }: { publications?: PublicationRowLike[]; onclick: () => void; class?: string } = $props();

  const badge = $derived(publicationBadge(summarizeRows(publications)));
</script>

{#if badge}
  <button type="button" class={cn("publication-badge inline-flex shrink-0 items-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&>*]:hover:bg-muted", className)}
    {onclick} title={badge.title} aria-label={`${badge.label}. Lihat atau ubah tanda posting`}>
    <StatusBadge tone={badge.tone} label={badge.label} class={cn("tabular-nums", badge.short && "max-[1099px]:hidden")} />
    {#if badge.short}<StatusBadge tone={badge.tone} label={badge.short} class="tabular-nums min-[1100px]:hidden" />{/if}
  </button>
{/if}
