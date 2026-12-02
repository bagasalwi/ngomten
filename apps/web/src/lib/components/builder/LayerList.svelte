<script lang="ts">
  import { patchLayers, type Layer, type LayerDoc } from "@mokusocial/template-engine";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { layerOrderList, moveLayerOrder } from "$lib/layer-canvas";
  import { PREVIEW_LAYER_EVENT } from "$lib/preview-tasks";
  import Icon from "../Icon.svelte";

  /**
   * Urutan lapisan: every layer of this content's copy of a builder design, the top one first.
   * A row picks the layer on the canvas; the buttons bring it forward or send it back one step,
   * lock it (it can still be picked, but not dragged or resized on the canvas) and hide or show
   * it. Every change returns a new copy of the design through `onchange`.
   */
  let { doc, pageId = "", onchange }: { doc: LayerDoc; pageId?: string; onchange: (next: LayerDoc) => void } = $props();

  const layers = $derived(layerOrderList(doc, pageId));
  const KIND: Record<string, string> = { glass: "Kartu kaca", video: "Video", image: "Foto", backdrop: "Latar buram", text: "Teks", badge: "Kategori", logo: "Logo", footer: "Footer", rect: "Bentuk", ellipse: "Bentuk", line: "Garis", icon: "Ikon", picture: "Gambar tetap" };
  let host: HTMLDetailsElement | undefined = $state();
  /** The canvas and the editor hear which layer was picked (the same event a click on the preview sends). */
  const pick = (l: Layer) => host?.dispatchEvent(new CustomEvent(PREVIEW_LAYER_EVENT, { bubbles: true, detail: l.id }));
  const set = (l: Layer, change: Partial<Layer>) => onchange(patchLayers(doc, pageId, [l.id], change));
  const step = (l: Layer, direction: 1 | -1) => { const next = moveLayerOrder(doc, pageId, l.id, direction); if (next !== doc) onchange(next); };
  const tool = (pressed = false) => buttonVariants({ variant: pressed ? "secondary" : "ghost", size: "icon-sm" });
</script>

<details bind:this={host} class="ins-details" data-testid="layer-list">
  <summary><span class="ll-title">Urutan lapisan<small>{layers.length}</small></span></summary>
  <div>
    <ul class="ll">
      {#each layers as l, index (l.id)}
        <li class="ll-row" class:is-hidden={l.hidden} data-layer={l.id}>
          <button type="button" class="ll-name" title="Pilih di gambar" onclick={() => pick(l)}><span>{l.name}</span>{#if KIND[l.type] && KIND[l.type] !== l.name}<small>{KIND[l.type]}</small>{/if}</button>
          <button type="button" class={tool()} aria-label="Majukan {l.name}" title="Maju satu lapis" disabled={index === 0} onclick={() => step(l, 1)}><Icon name="arrow-up" size={14} /></button>
          <button type="button" class={tool()} aria-label="Mundurkan {l.name}" title="Mundur satu lapis" disabled={index === layers.length - 1} onclick={() => step(l, -1)}><Icon name="arrow-down" size={14} /></button>
          <button type="button" class={tool(l.locked)} aria-pressed={l.locked} aria-label="{l.locked ? 'Buka kunci' : 'Kunci'} {l.name}" title={l.locked ? "Terkunci: tidak bisa diseret di gambar. Klik untuk membuka." : "Kunci supaya tidak tergeser"} onclick={() => set(l, { locked: !l.locked })}><Icon name="lock" size={14} /></button>
          <button type="button" class={tool()} aria-pressed={!l.hidden} aria-label="{l.hidden ? 'Tampilkan' : 'Sembunyikan'} {l.name}" title={l.type === "video" ? "Video selalu tampil" : l.hidden ? "Tampilkan" : "Sembunyikan"} disabled={l.type === "video"} onclick={() => set(l, { hidden: !l.hidden })}><Icon name={l.hidden ? "eye-off" : "eye"} size={14} /></button>
        </li>
      {/each}
    </ul>
    <p class="text-muted-foreground mb-0 text-xs">Lapisan paling atas menutupi yang di bawahnya. Lapisan yang dikunci tetap bisa dipilih, tetapi tidak bisa diseret atau diubah ukurannya di gambar.</p>
  </div>
</details>

<style>
  .ll-title { display: inline-flex; align-items: baseline; gap: .5rem; }
  .ll-title small { color: var(--muted-foreground); font-weight: 400; }
  .ll { display: grid; gap: .125rem; margin: 0; padding: 0; list-style: none; }
  .ll-row { display: flex; min-width: 0; align-items: center; gap: .125rem; }
  .ll-row.is-hidden .ll-name { color: var(--muted-foreground); text-decoration: line-through; }
  .ll-name {
    display: flex; min-width: 0; flex: 1; align-items: baseline; gap: .4rem; min-height: 2rem; padding: 0 .5rem; border: 0; border-radius: calc(var(--radius) * .6);
    background: transparent; color: inherit; font: inherit; font-size: .8125rem; text-align: left; cursor: pointer;
  }
  .ll-name:hover { background: var(--muted); }
  .ll-name:focus-visible { outline: 2px solid var(--ring); outline-offset: -2px; }
  .ll-name span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ll-name small { flex: none; color: var(--muted-foreground); font-size: .6875rem; }
</style>
