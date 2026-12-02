<script lang="ts">
  import WorkspaceFontOptions from "$lib/components/WorkspaceFontOptions.svelte";
  import {
    LAYER_FONT_OPTIONS, applyDesignTone, designTones, layerDocPage, layerDocSize, layerGroups, moveLayerGroup, patchLayerGroup, scaleLayerGroup,
    type Layer, type LayerDoc, type LayerGroup,
  } from "@mokusocial/template-engine";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { ui } from "$lib/ui-classes";
  import Icon from "../Icon.svelte";

  /**
   * Tata letak: this content's own copy of a builder design, changed part by part (a part is the
   * layers that belong together: a card with its texts, the logo capsule, a row). Each part can be
   * moved, made smaller or larger, hidden, and restyled where it has something to restyle: its
   * main text (font, size, colours), its category chips, its glass (blur, strength, light or dark).
   * A ready design with more than one colour set (Obrolan: Gelap / Putih) gets Warna desain on top.
   * Every change returns a new document through `onchange`; the template itself is never touched.
   */
  let { doc, pageId = "", onchange }: {
    doc: LayerDoc;
    /** The page being edited (carousels); "" is the first. */
    pageId?: string;
    onchange: (next: LayerDoc) => void;
  } = $props();

  const size = $derived(layerDocSize(doc));
  const groups = $derived(layerGroups(doc, pageId));
  const tones = $derived(designTones(doc));
  const layers = $derived(layerDocPage(doc, pageId).layers);
  const layer = (id: string | null): Layer | undefined => (id ? layers.find((l) => l.id === id) : undefined);
  /** Which part's controls are open (one at a time keeps the panel short): the first, until the person picks ("" = all closed). */
  let chosen: string | null = $state(null);
  const open = $derived(chosen !== null && (chosen === "" || groups.some((g) => g.key === chosen)) ? chosen : groups[0]?.key ?? "");

  const move = (g: LayerGroup, axis: "x" | "y", to: number) => onchange(moveLayerGroup(doc, pageId, g.key, axis === "x" ? to - g.box.x : 0, axis === "y" ? to - g.box.y : 0));
  // Perkecil / Perbesar keep the part's top edge and its middle: it grows downward.
  const scale = (g: LayerGroup, factor: number) => onchange(scaleLayerGroup(doc, pageId, g.key, factor, "top"));
  const patch = (g: LayerGroup, ids: Array<string | null>, change: Partial<Layer>) => onchange(patchLayerGroup(doc, pageId, g.key, ids.filter((id): id is string => Boolean(id)), change));
  const centre = (g: LayerGroup) => onchange(moveLayerGroup(doc, pageId, g.key, Math.round((size.width - g.box.w) / 2) - g.box.x, 0));
  const hex = (value: string, fallback: string) => (/^#[0-9a-f]{6}/i.test(value) ? value.slice(0, 7) : fallback);
  const dark = (fill: string) => { const v = hex(fill, "#FFFFFF"); return (parseInt(v.slice(1, 3), 16) * 299 + parseInt(v.slice(3, 5), 16) * 587 + parseInt(v.slice(5, 7), 16) * 114) / 255000 < .45; };
  const number = (event: Event) => (event.currentTarget as HTMLInputElement).valueAsNumber;
</script>

{#if tones.tones.length}
  <div class="ins-label" data-testid="design-tone">
    <span id="design-tone-label">Warna desain</span>
    <div class="seg" role="group" aria-labelledby="design-tone-label">
      {#each tones.tones as tone (tone.id)}
        <button type="button" aria-pressed={tones.current === tone.id} onclick={() => onchange(applyDesignTone(doc, tone.id))}>{tone.label}</button>
      {/each}
    </div>
    <p class={ui.hint}>Latar dan warna elemen ikut berganti. Posisi dan ukuran yang sudah diatur tetap.</p>
  </div>
{/if}
{#if !groups.length}
  <p class={ui.hint}>Desain ini belum punya bagian yang bisa diatur dari sini. Pakai “Edit desain konten ini” untuk mengubahnya.</p>
{:else}
  <div class="la-parts">
    {#each groups as g (g.key)}
      {@const main = layer(g.mainText)}
      {@const badge = layer(g.badge)}
      {@const pane = layer(g.glass[0] ?? null)}
      <details class="ins-details" open={open === g.key} ontoggle={(e) => { if (e.currentTarget.open) chosen = g.key; else if (open === g.key) chosen = ""; }} data-testid="layout-part" data-part={g.label}>
        <summary><span class="la-name">{g.label}{#if g.hidden}<span class={badgeVariants({ variant: "secondary" })}>Disembunyikan</span>{/if}</span></summary>
        <div>
          <label class="ins-label">
            <span class="ins-label-row"><span>Naik / turun</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(g.box.y)} px</span></span>
            <input type="range" class={ui.range} min={-Math.round(g.box.h / 2)} max={Math.round(size.height - g.box.h / 2)} step="2" value={g.box.y} oninput={(e) => move(g, "y", number(e))} aria-label="Naik / turun {g.label}" />
          </label>
          <label class="ins-label">
            <span class="ins-label-row"><span>Kiri / kanan</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(g.box.x)} px</span></span>
            <input type="range" class={ui.range} min={-Math.round(g.box.w / 2)} max={Math.round(size.width - g.box.w / 2)} step="2" value={g.box.x} oninput={(e) => move(g, "x", number(e))} aria-label="Kiri / kanan {g.label}" />
          </label>
          <div class="la-row">
            <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} onclick={() => scale(g, 1 / 1.05)} aria-label="Perkecil {g.label}"><Icon name="minus" size={14} />Perkecil</button>
            <button type="button" class={buttonVariants({ variant: "outline", size: "sm" })} onclick={() => scale(g, 1.05)} aria-label="Perbesar {g.label}"><Icon name="plus" size={14} />Perbesar</button>
            <button type="button" class={buttonVariants({ variant: "ghost", size: "sm" })} onclick={() => centre(g)}>Ke tengah</button>
          </div>

          {#if main}
            <div class="la-block">
              <span class="ins-title">Teks utama</span>
              <label class="ins-label">Font
                <select class={ui.select} value={main.font} onchange={(e) => patch(g, [g.mainText], { font: e.currentTarget.value })}>
                  {#each LAYER_FONT_OPTIONS as font (font.id)}<option value={font.id}>{font.label}</option>{/each}<WorkspaceFontOptions />
                </select>
              </label>
              <label class="ins-label">
                <span class="ins-label-row"><span>Ukuran huruf</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(main.size)} px</span></span>
                <input type="range" class={ui.range} min="16" max="220" step="2" value={main.size} oninput={(e) => patch(g, [g.mainText], { size: number(e) })} />
              </label>
              <div class="la-colours">
                <label class="ins-label">Warna teks<input type="color" class={ui.color} value={hex(main.color, "#ffffff")} oninput={(e) => patch(g, [g.mainText], { color: e.currentTarget.value })} /></label>
                <label class="ins-label">Kata tebal<input type="color" class={ui.color} value={hex(main.emph, "#ffe86a")} oninput={(e) => patch(g, [g.mainText], { emph: e.currentTarget.value })} /></label>
              </div>
            </div>
          {/if}

          {#if badge}
            <div class="la-block">
              <span class="ins-title">Kategori</span>
              <div class="la-colours">
                <label class="ins-label">Warna label<input type="color" class={ui.color} value={hex(badge.fill, "#ffe02e")} oninput={(e) => patch(g, [g.badge], { fill: e.currentTarget.value })} /></label>
                <label class="ins-label">Warna teks<input type="color" class={ui.color} value={hex(badge.color, "#171717")} oninput={(e) => patch(g, [g.badge], { color: e.currentTarget.value })} /></label>
              </div>
            </div>
          {/if}

          {#if pane}
            <div class="la-block">
              <span class="ins-title">Kaca</span>
              <label class="ins-label">
                <span class="ins-label-row"><span>Buram</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(pane.blur)} px</span></span>
                <input type="range" class={ui.range} min="0" max="100" step="2" value={pane.blur} oninput={(e) => patch(g, g.glass, { blur: number(e) })} />
              </label>
              <label class="ins-label">
                <span class="ins-label-row"><span>Kepekatan</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(pane.tint * 100)}%</span></span>
                <input type="range" class={ui.range} min="0" max="1" step="0.02" value={pane.tint} oninput={(e) => patch(g, g.glass, { tint: number(e) })} />
              </label>
              <div class="seg" role="group" aria-label="Jenis kaca">
                <button type="button" aria-pressed={!dark(pane.fill)} onclick={() => patch(g, g.glass, { fill: "#FFFFFF", tint: Math.min(pane.tint, .3) || .2 })}>Terang</button>
                <button type="button" aria-pressed={dark(pane.fill)} onclick={() => patch(g, g.glass, { fill: "#101014", tint: Math.max(pane.tint, .6) })}>Gelap</button>
              </div>
            </div>
          {/if}

          {#if !g.hasVideo}
            <label class="ins-check"><input type="checkbox" class={ui.checkbox} checked={!g.hidden} onchange={(e) => patch(g, g.ids, { hidden: !e.currentTarget.checked })} />Tampilkan bagian ini</label>
          {/if}
        </div>
      </details>
    {/each}
  </div>
{/if}

<style>
  .la-parts { display: grid; gap: .5rem; }
  .la-name { display: inline-flex; align-items: center; gap: .5rem; }
  .la-row { display: flex; flex-wrap: wrap; gap: .5rem; }
  .la-block { display: grid; gap: .6rem; padding-top: .75rem; border-top: 1px solid var(--border); }
  .la-colours { display: grid; grid-template-columns: 1fr 1fr; gap: .75rem; }
</style>
