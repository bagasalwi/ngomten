<script lang="ts">
  import { onMount } from "svelte";
  import { brandColors, colorChoices, loadRecentColors, normalHex, recentColors } from "$lib/color-memory";
  import { useWorkspaceBrand } from "$lib/workspace-brand";

  /**
   * Quick choices under a colour field: the workspace's brand colours, then the colours used last
   * on this device. A click picks the colour; nothing is drawn when there is nothing to offer.
   */
  let { value = "", label, onpick }: { value?: string; label: string; onpick: (color: string) => void } = $props();

  const brand = useWorkspaceBrand();
  onMount(loadRecentColors);
  const choices = $derived(colorChoices($brand, $recentColors));
  const brandCount = $derived(brandColors($brand).length);
  const current = $derived(normalHex(value));
</script>

{#if choices.length}
  <div class="color-choices" role="group" aria-label="Pilihan cepat {label.toLowerCase()}" data-testid="color-choices">
    {#each choices as choice, index (choice.color)}
      {#if index === brandCount && brandCount > 0}<span class="color-choices__rule" aria-hidden="true"></span>{/if}
      <button type="button" class="color-choice" aria-label="{choice.label} {choice.color}" title="{choice.label} · {choice.color}" aria-pressed={current === choice.color} onclick={() => onpick(choice.color)}>
        <span style:background={choice.color}></span>
      </button>
    {/each}
  </div>
{/if}

<style>
  /* The same chip as the editors' colour swatches (studio.css .swatch), a little smaller. */
  .color-choices { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem; margin-top: .375rem; }
  .color-choice { width: 1.75rem; height: 1.75rem; padding: .18rem; border: 1px solid var(--border); border-radius: .45rem; background: var(--card); cursor: pointer; }
  .color-choice span { display: block; width: 100%; height: 100%; border-radius: .28rem; box-shadow: inset 0 0 0 1px rgb(0 0 0 / .12); }
  .color-choice[aria-pressed="true"] { border-color: var(--foreground); box-shadow: inset 0 0 0 1px var(--foreground); }
  .color-choice:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
  .color-choices__rule { width: 1px; height: 1.25rem; margin-inline: .15rem; background: var(--border); }
  /* Fingers: the chips grow to a size that can be hit. */
  @media (hover: none) { .color-choice { width: 2.25rem; height: 2.25rem; } }
</style>
