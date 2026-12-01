<script lang="ts" generics="T extends { id: string; name: string; desc?: string }">
  import type { Snippet } from "svelte";
  import { groupTemplates } from "$lib/template-groups";

  /**
   * The Template panel of both editors: small cards in groups ("Sering dipakai" first, then by
   * family), the one in use ringed in ink and marked "Dipakai". A click picks a template; a click
   * on the one in use does nothing. The caller draws each card's example (`art`).
   */
  let { items, activeId, frequentIds = [], ratio = "4 / 5", busy = false, art, onPick }: {
    items: readonly T[];
    activeId: string;
    /** The workspace's most used templates ($lib/template-usage), most used first. */
    frequentIds?: readonly string[];
    /** The frame of the examples: "9 / 16" for Reels, "4 / 5" for images. */
    ratio?: string;
    /** A switch is on its way: the cards wait. */
    busy?: boolean;
    art: Snippet<[T]>;
    onPick: (item: T) => void;
  } = $props();

  const groups = $derived(groupTemplates(items, frequentIds));
</script>

<div class="tpl-gallery" data-testid="template-gallery">
  {#each groups as group (group.label)}
    <div class="tpl-group" role="group" aria-label={group.label}>
      {#if groups.length > 1}<p class="tpl-group__label"><span>{group.label}</span><span class="tpl-group__count">{group.items.length}</span></p>{/if}
      <div class="tpl-grid">
        {#each group.items as item (item.id)}
          {@const active = item.id === activeId}
          <button type="button" class="tpl-card" aria-pressed={active} aria-label={`Pakai template ${item.name}`} title={item.desc || item.name} disabled={busy} onclick={() => { if (!active) onPick(item); }}>
            <span class="tpl-card__art" style:aspect-ratio={ratio} aria-hidden="true" inert>{@render art(item)}</span>
            <strong class="tpl-card__name">{item.name}</strong>
            {#if active}<span class="tpl-card__mark">Dipakai</span>{/if}
          </button>
        {/each}
      </div>
    </div>
  {/each}
</div>

<style>
  .tpl-gallery { display: grid; gap: 1rem; }
  .tpl-group { display: grid; gap: .5rem; min-width: 0; }
  .tpl-group__label { display: flex; align-items: baseline; gap: .375rem; margin: 0; color: var(--muted-foreground); font-size: .75rem; font-weight: 600; }
  .tpl-group__count { font-weight: 400; font-variant-numeric: tabular-nums; }
  /* Three cards a row in the panel at its usual width, more as it widens (and on a phone's sheet). */
  .tpl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(5.25rem, 1fr)); gap: .5rem; }
  .tpl-card { display: grid; align-content: start; gap: .25rem; min-width: 0; padding: .25rem .25rem .375rem; border: 1px solid var(--border); border-radius: .625rem; background: var(--card); color: var(--foreground); text-align: left; cursor: pointer; }
  .tpl-card:hover { border-color: color-mix(in oklab, var(--muted-foreground) 45%, var(--border)); }
  .tpl-card:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
  .tpl-card:disabled { cursor: progress; opacity: .7; }
  .tpl-card[aria-pressed="true"] { border-color: var(--foreground); box-shadow: inset 0 0 0 1px var(--foreground); cursor: default; }
  .tpl-card__art { display: grid; place-items: center; overflow: hidden; width: 100%; border-radius: .375rem; background: var(--muted); pointer-events: none; }
  .tpl-card__art > :global(*) { width: 100%; }
  .tpl-card__name { display: -webkit-box; overflow: hidden; padding: 0 .125rem; font-size: .75rem; font-weight: 600; line-height: 1.3; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow-wrap: anywhere; }
  .tpl-card__mark { padding: 0 .125rem; font-size: .6875rem; font-weight: 600; }
</style>
