<script lang="ts">
  import WorkspaceFontOptions from "$lib/components/WorkspaceFontOptions.svelte";
  import {
    LAYER_FONT_OPTIONS, layerDocPage, layerDocSize, layerStretchRoom, layersOfTask, logoBacking, moveLayers, partOfLayer, patchLayers, scaleLayers, stretchLayer,
    type Layer, type LayerDoc,
  } from "@mokusocial/template-engine";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";

  /**
   * The controls of a builder design's elements that belong to one panel (Kartu: the glass panes;
   * Gambar / Video: the video, photos and the blurred backdrop; Judul, Teks lain, Sumber, Kategori,
   * Logo, Footer: their layers). A click on an element in the preview opens its panel with that
   * element's block open. Every change returns a new copy of the document through `onchange`.
   */
  let { doc, base = null, pageId = "", task, selectedId = "", selectedAt = 0, onchange }: {
    doc: LayerDoc;
    /** The template's own design: an element's size is shown as a percentage of its size there. */
    base?: LayerDoc | null;
    pageId?: string;
    task: string;
    /** The layer clicked in the preview, if it is one of this panel's. */
    selectedId?: string;
    /** Counts the clicks in the preview, so a second click on the same element opens its block again. */
    selectedAt?: number;
    onchange: (next: LayerDoc) => void;
  } = $props();

  const size = $derived(layerDocSize(doc));
  const layers = $derived(layersOfTask(doc, pageId, task));
  const baseLayers = $derived(base ? layerDocPage(base, pageId).layers : []);
  /** Sizes as first seen, for designs without a template to compare with (a plain cache: reading it must not redraw). */
  const firstSeen = new Map<string, { w: number; h: number; radius: number }>();
  const baseBox = (l: Layer) => {
    const original = baseLayers.find((item) => item.id === l.id && item.type === l.type);
    if (original && original.w > 0 && original.h > 0) return original;
    if (!firstSeen.has(l.id)) firstSeen.set(l.id, { w: l.w, h: l.h, radius: l.radius });
    return firstSeen.get(l.id)!;
  };
  /**
   * A photo or the video in a box of its own is sized by its height alone (Tinggi); every other
   * element, and a picture that fills the frame, as a whole (Ukuran).
   */
  const isMedia = (l: Layer) => (l.type === "video" || l.type === "image") && !(l.w >= size.width * .95 && l.h >= size.height * .95);
  /**
   * The document with a photo or video that was once enlarged as a whole (wider than its place in
   * the card) put back to the template's width and corners, so its height can be set from there.
   */
  const settled = (l: Layer): LayerDoc => {
    const b = baseBox(l);
    if (l.w === b.w || Math.abs((l.w / l.h) / (b.w / b.h) - 1) > .03) return doc;
    return patchLayers(doc, pageId, [l.id], { x: Math.round(l.x + (l.w - b.w) / 2), w: b.w, h: b.h, radius: b.radius });
  };
  const percent = (l: Layer) => Math.round(isMedia(l) ? (l.h / baseBox(l).h) * 100 : (l.w / baseBox(l).w) * 100);
  /** How far Tinggi can go: 150%, or less where what is below the picture would leave the frame. */
  const tallest = (l: Layer) => {
    const from = settled(l), now = layerDocPage(from, pageId).layers.find((item) => item.id === l.id) ?? l;
    return Math.max(50, Math.min(150, Math.floor(((now.h + layerStretchRoom(from, pageId, l.id)) / baseBox(l).h) * 100)));
  };

  /**
   * Which element's block is open: what the person opened or closed by hand since the last click
   * in the preview, else the clicked element, else the only one.
   */
  let chosen = $state<{ id: string; at: number } | null>(null);
  const open = $derived(chosen && chosen.at === selectedAt ? chosen.id : layers.some((l) => l.id === selectedId) ? selectedId : layers.length === 1 ? layers[0].id : "");

  /** A glass pane is moved and resized together with what sits on it, unless the person unties it. */
  let alone = $state<Record<string, boolean>>({});
  const idsFor = (l: Layer) => (l.type === "glass" && !alone[l.id] ? partOfLayer(doc, pageId, l.id) : [l.id]);
  /** Lines in a pane's part (Obrolan's line under the top bar): shown or hidden from the pane's block. */
  const partLines = (l: Layer) => { const ids = partOfLayer(doc, pageId, l.id); return layerDocPage(doc, pageId).layers.filter((item) => item.type === "line" && ids.includes(item.id)); };
  const withContent = (l: Layer) => l.type === "glass" && partOfLayer(doc, pageId, l.id).length > 1;

  // Ukuran keeps the element's top edge and its middle: it grows downward. Tinggi (photos, the video) changes
  // the height alone, as the video box does in Classic White: the texts under it and its card follow.
  const move = (l: Layer, axis: "x" | "y", to: number) => onchange(moveLayers(doc, pageId, idsFor(l), axis === "x" ? to - l.x : 0, axis === "y" ? to - l.y : 0));
  const resize = (l: Layer, to: number) => { const target = (baseBox(l).w * to) / 100; if (l.w > 0 && target > 0) onchange(scaleLayers(doc, pageId, idsFor(l), target / l.w, "top")); };
  const stretch = (l: Layer, to: number) => { const next = stretchLayer(settled(l), pageId, l.id, (baseBox(l).h * to) / 100); if (next !== doc) onchange(next); };
  const patch = (l: Layer, change: Partial<Layer>) => onchange(patchLayers(doc, pageId, [l.id], change));
  const hex = (value: string, fallback: string) => (/^#[0-9a-f]{6}/i.test(value) ? value.slice(0, 7) : fallback);
  const dark = (fill: string) => { const v = hex(fill, "#FFFFFF"); return (parseInt(v.slice(1, 3), 16) * 299 + parseInt(v.slice(3, 5), 16) * 587 + parseInt(v.slice(5, 7), 16) * 114) / 255000 < .45; };
  const number = (event: Event) => (event.currentTarget as HTMLInputElement).valueAsNumber;
  /** Latar logo: quick colours for the shape behind a logo (the Mokultur logo is yellow, so white or black suit it). */
  const LOGO_BACKINGS: Array<[string, string]> = [["#FFFFFF", "Putih"], ["#FFE02E", "Kuning"], ["#111111", "Hitam"]];
  const sameColour = (a: string, b: string) => hex(a, "").toLowerCase() === b.toLowerCase();
  const KIND: Record<string, string> = { glass: "Kartu kaca", video: "Video", image: "Foto", backdrop: "Latar buram", text: "Teks", badge: "Kategori", logo: "Logo", footer: "Footer" };
</script>

{#if layers.length}
  <div class="le-list" data-testid="element-controls" data-element-task={task}>
    {#each layers as l (l.id)}
      <details class="ins-details" open={open === l.id} ontoggle={(e) => { if (e.currentTarget.open) chosen = { id: l.id, at: selectedAt }; else if (open === l.id) chosen = { id: "", at: selectedAt }; }} data-testid="element" data-element={l.name} data-selected={selectedId === l.id ? "" : undefined}>
        <summary><span class="le-name">{l.name}{#if l.name !== KIND[l.type]}<small>{KIND[l.type]}</small>{/if}{#if l.hidden}<span class={badgeVariants({ variant: "secondary" })}>Disembunyikan</span>{/if}</span></summary>
        <div>
          {#if l.type !== "backdrop"}
            <label class="ins-label">
              <span class="ins-label-row"><span>Naik / turun</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(l.y)} px</span></span>
              <input type="range" class={ui.range} min={-Math.round(l.h / 2)} max={Math.round(size.height - l.h / 2)} step="2" value={l.y} oninput={(e) => move(l, "y", number(e))} aria-label="Naik / turun {l.name}" />
            </label>
            <label class="ins-label">
              <span class="ins-label-row"><span>Kiri / kanan</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(l.x)} px</span></span>
              <input type="range" class={ui.range} min={-Math.round(l.w / 2)} max={Math.round(size.width - l.w / 2)} step="2" value={l.x} oninput={(e) => move(l, "x", number(e))} aria-label="Kiri / kanan {l.name}" />
            </label>
            {#if isMedia(l)}
              {@const most = tallest(l)}
              <label class="ins-label">
                <span class="ins-label-row"><span>Tinggi</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{percent(l)}%</span></span>
                <input type="range" class={ui.range} min="50" max={most} step="1" value={Math.min(most, Math.max(50, percent(l)))} oninput={(e) => stretch(l, number(e))} aria-label="Tinggi {l.name}" />
              </label>
              <p class={ui.hint}>Bertambah ke bawah, lebarnya tetap. Teks dan kartu di bawahnya ikut turun.{most < 150 ? ` Batasnya ${most}%: lebih dari itu, isi di bawahnya keluar dari bingkai. Naikkan kartunya dulu kalau perlu lebih tinggi.` : ""}</p>
            {:else if l.type !== "text"}
              <label class="ins-label">
                <span class="ins-label-row"><span>Ukuran</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{percent(l)}%</span></span>
                <input type="range" class={ui.range} min="50" max="150" step="1" value={Math.min(150, Math.max(50, percent(l)))} oninput={(e) => resize(l, number(e))} aria-label="Ukuran {l.name}" />
              </label>
            {/if}
            {#if withContent(l)}
              <label class="ins-check"><input type="checkbox" class={ui.checkbox} checked={!alone[l.id]} onchange={(e) => (alone = { ...alone, [l.id]: !e.currentTarget.checked })} />Geser dan ubah ukuran beserta isinya</label>
            {/if}
          {/if}

          {#if l.type === "glass"}
            <label class="ins-label">
              <span class="ins-label-row"><span>Kepekatan latar</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(l.tint * 100)}%</span></span>
              <input type="range" class={ui.range} min="0" max="1" step="0.02" value={l.tint} oninput={(e) => patch(l, { tint: number(e) })} aria-label="Kepekatan latar {l.name}" />
            </label>
            <label class="ins-label">
              <span class="ins-label-row"><span>Buram</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(l.blur)} px</span></span>
              <input type="range" class={ui.range} min="0" max="100" step="2" value={l.blur} oninput={(e) => patch(l, { blur: number(e) })} />
            </label>
            <div class="seg" role="group" aria-label="Jenis kaca">
              <button type="button" aria-pressed={!dark(l.fill)} onclick={() => patch(l, { fill: "#FFFFFF", tint: Math.min(l.tint, .3) || .2 })}>Terang</button>
              <button type="button" aria-pressed={dark(l.fill)} onclick={() => patch(l, { fill: "#101014", tint: Math.max(l.tint, .6) })}>Gelap</button>
            </div>
            {#each partLines(l) as line (line.id)}
              <label class="ins-check"><input type="checkbox" class={ui.checkbox} checked={!line.hidden} onchange={(e) => patch(line, { hidden: !e.currentTarget.checked })} />Tampilkan {line.name.toLowerCase()}</label>
            {/each}
          {:else if l.type === "backdrop"}
            <label class="ins-label">
              <span class="ins-label-row"><span>Buram</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(l.blur)} px</span></span>
              <input type="range" class={ui.range} min="0" max="120" step="2" value={l.blur} oninput={(e) => patch(l, { blur: number(e) })} />
            </label>
            <label class="ins-label">
              <span class="ins-label-row"><span>Gelapkan</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(l.dim * 100)}%</span></span>
              <input type="range" class={ui.range} min="0" max="0.8" step="0.05" value={l.dim} oninput={(e) => patch(l, { dim: number(e) })} />
            </label>
          {:else if l.type === "text"}
            <label class="ins-label">Font
              <select class={ui.select} value={l.font} onchange={(e) => patch(l, { font: e.currentTarget.value })}>
                {#each LAYER_FONT_OPTIONS as font (font.id)}<option value={font.id}>{font.label}</option>{/each}<WorkspaceFontOptions />
              </select>
            </label>
            <label class="ins-label">
              <span class="ins-label-row"><span>Ukuran huruf</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(l.size)} px</span></span>
              <input type="range" class={ui.range} min="12" max="220" step="2" value={l.size} oninput={(e) => patch(l, { size: number(e) })} aria-label="Ukuran huruf {l.name}" />
            </label>
            <div class="le-colours">
              <label class="ins-label">Warna teks<input type="color" class={ui.color} value={hex(l.color, "#ffffff")} oninput={(e) => patch(l, { color: e.currentTarget.value })} /></label>
              <label class="ins-label">Kata tebal<input type="color" class={ui.color} value={hex(l.emph, "#ffe86a")} oninput={(e) => patch(l, { emph: e.currentTarget.value })} /></label>
            </div>
            <div class="seg" role="group" aria-label="Rata teks">
              {#each [["left", "Kiri"], ["center", "Tengah"], ["right", "Kanan"]] as [id, label] (id)}
                <button type="button" aria-pressed={l.align === id} onclick={() => patch(l, { align: id as Layer["align"] })}>{label}</button>
              {/each}
            </div>
          {:else if l.type === "badge"}
            <label class="ins-label">
              <span class="ins-label-row"><span>Ukuran huruf</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(l.size)} px</span></span>
              <input type="range" class={ui.range} min="12" max="80" step="1" value={l.size} oninput={(e) => patch(l, { size: number(e) })} />
            </label>
            <div class="le-colours">
              <label class="ins-label">Warna label<input type="color" class={ui.color} value={hex(l.fill, "#ffe02e")} oninput={(e) => patch(l, { fill: e.currentTarget.value })} /></label>
              <label class="ins-label">Warna teks<input type="color" class={ui.color} value={hex(l.color, "#171717")} oninput={(e) => patch(l, { color: e.currentTarget.value })} /></label>
            </div>
          {:else if l.type === "logo"}
            {@const backing = logoBacking(doc, pageId, l.id)}
            {#if backing}
              <div class="ins-label" data-testid="logo-backing">
                <span id="logo-backing-{l.id}">Latar logo</span>
                <div class="seg" role="group" aria-labelledby="logo-backing-{l.id}">
                  {#each LOGO_BACKINGS as [colour, label] (colour)}
                    <button type="button" aria-pressed={!backing.hidden && sameColour(backing.fill, colour)} onclick={() => patch(backing, { fill: colour, hidden: false })}>{label}</button>
                  {/each}
                  <button type="button" aria-pressed={backing.hidden} onclick={() => patch(backing, { hidden: true })}>Tanpa</button>
                </div>
              </div>
              <label class="ins-label">Warna lain<input type="color" class={ui.color} value={hex(backing.fill, "#ffffff")} oninput={(e) => patch(backing, { fill: e.currentTarget.value, hidden: false })} /></label>
            {/if}
          {/if}

          {#if l.type === "glass" || l.type === "image" || l.type === "video"}
            <label class="ins-label">
              <span class="ins-label-row"><span>Sudut</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(l.radius)} px</span></span>
              <input type="range" class={ui.range} min="0" max="200" step="2" value={Math.min(200, l.radius)} oninput={(e) => patch(l, { radius: number(e) })} />
            </label>
          {/if}
          {#if l.type !== "video"}
            <label class="ins-check"><input type="checkbox" class={ui.checkbox} checked={!l.hidden} onchange={(e) => patch(l, { hidden: !e.currentTarget.checked })} />Tampilkan elemen ini</label>
          {/if}
        </div>
      </details>
    {/each}
  </div>
{/if}

<style>
  .le-list { display: grid; gap: .5rem; }
  .le-name { display: inline-flex; align-items: baseline; gap: .5rem; }
  .le-name small { color: var(--muted-foreground); font-size: .75rem; font-weight: 400; }
  .le-colours { display: grid; grid-template-columns: 1fr 1fr; gap: .75rem; }
  [data-selected] { border-color: var(--ring); }
</style>
