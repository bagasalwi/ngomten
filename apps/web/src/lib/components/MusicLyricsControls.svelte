<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher } from "svelte";
  import { MUSIC_LYRICS_FIELDS, resolveMusicLyrics } from "@mokusocial/template-engine";
  import { cardReelsPartForGroup, musicSelection } from "$lib/card-reels-edit";
  import { taskForGroup } from "$lib/editor-tasks";
  import HexColorControl from "./HexColorControl.svelte";
  import LyricsFontPicker from "./LyricsFontPicker.svelte";
  import Icon from "./Icon.svelte";
  export let value: Record<string, any>;
  /** "media": video framing + media fields; "style": lyrics look and song card design. */
  export let section: "media" | "style" = "style";
  const dispatch = createEventDispatcher();
  $: config = resolveMusicLyrics(value);
  $: fields = MUSIC_LYRICS_FIELDS.filter(f => (section === "media" ? f.group === "Media" : f.group !== "Media"));
  // Lyrics first: it is what editors tune most.
  $: groups = [...new Set(fields.map(f => f.group))].sort((a, b) => (a === "Lirik" ? -1 : b === "Lirik" ? 1 : 0));
  const mediaFitOptions = [
    { value: "blur-backdrop", label: "Blur", hint: "Video utuh dengan latar blur dari video yang sama" },
    { value: "contain", label: "Polos", hint: "Video utuh di atas latar warna polos" },
    { value: "cover", label: "Penuh", hint: "Video memenuhi seluruh layar, sisi luar terpotong" },
  ];
  function update(key: string, next: unknown) { dispatch("change", { ...value, [key]: next }); }
  // Lyric font: the sample below the picker shows the chosen font on this output's own lyrics.
  $: sampleLine = (config.lyrics?.lines || []).find((line: any) => line?.text?.trim()) || { text: "夜に駆ける", romanized: "Yoru ni kakeru" };
  function patch(next: Record<string, unknown>) { dispatch("change", { ...value, ...next }); }
</script>

{#if section === "media"}
  <section class="ins-section" data-task="media" data-task-adv on:focusin={() => musicSelection.set("media")}>
    <div class="ins-heading">
      <h3>Bingkai video</h3>
      <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" title="Kembalikan ukuran dan posisi video" disabled={config.mediaScale === 1 && !config.mediaOffsetX && config.mediaOffsetY === -260} on:click={() => patch({ mediaScale: 1, mediaOffsetX: 0, mediaOffsetY: -260 })}><Icon name="refresh" size={13} />Reset</button>
    </div>
    <div class="ins-label">
      <span id="music-media-fit">Latar</span>
      <div class="seg" role="group" aria-labelledby="music-media-fit">
        {#each mediaFitOptions as option}
          <button type="button" aria-pressed={config.mediaFit === option.value} title={option.hint} on:click={() => update('mediaFit', option.value)}>{option.label}</button>
        {/each}
      </div>
    </div>
    {#if config.mediaFit === "blur-backdrop"}
      <label class="ins-label">
        <span class="ins-label-row"><span>Kekuatan blur latar</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{config.blurIntensity}px</span></span>
        <input type="range" min="0" max="40" step="1" value={config.blurIntensity} on:input={e => update('blurIntensity', e.currentTarget.valueAsNumber)} class="{ui.range}" />
      </label>
    {/if}
    <label class="ins-label">
      <span class="ins-label-row"><span>Ukuran video</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(config.mediaScale * 100)}%</span></span>
      <input type="range" min="0.35" max="2" step="0.05" value={config.mediaScale} on:input={e => update('mediaScale', e.currentTarget.valueAsNumber)} class="{ui.range}" />
    </label>
    <label class="ins-label">
      <span class="ins-label-row"><span>Posisi horizontal</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{config.mediaOffsetX > 0 ? `+${config.mediaOffsetX}` : config.mediaOffsetX}px</span></span>
      <input type="range" min="-540" max="540" step="5" value={config.mediaOffsetX} on:input={e => update('mediaOffsetX', e.currentTarget.valueAsNumber)} class="{ui.range}" />
    </label>
    <label class="ins-label">
      <span class="ins-label-row"><span>Posisi vertikal</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{config.mediaOffsetY > 0 ? `+${config.mediaOffsetY}` : config.mediaOffsetY}px</span></span>
      <input type="range" min="-960" max="960" step="5" value={config.mediaOffsetY} on:input={e => update('mediaOffsetY', e.currentTarget.valueAsNumber)} class="{ui.range}" />
    </label>
    <p class="text-muted-foreground text-xs">Atau geser video, lirik, kartu, dan logo langsung di preview.</p>
  </section>
{/if}

<div class="ins-section">
  {#if section === "style"}<div class="ins-heading"><h3>Gaya lirik &amp; kartu lagu</h3></div>{/if}
  {#each groups as group}
    <!-- Focusing a field selects the element it sizes in the preview. -->
    <details class="ins-details" open={group === 'Lirik' || group === 'Media'} data-task={taskForGroup(group)} data-task-adv on:focusin={() => musicSelection.set(cardReelsPartForGroup(group))}>
      <summary>{group}</summary>
      {#if group === "Lirik"}
        <LyricsFontPicker family={config.lyricsFontFamily} bold={config.lyricsBold} color={config.lyricsTextColor} secondaryColor={config.lyricsSecondaryColor} background={config.mediaBg} sample={sampleLine} on:change={e => update("lyricsFontFamily", e.detail)} />
      {/if}
      <div class="grid grid-cols-12 gap-x-2 gap-y-2">
        {#each fields.filter(f => f.group === group) as field (field.key)}
          <div class={field.type === 'checkbox' ? 'col-span-12' : field.type === 'color' ? 'col-span-12 sm:col-span-6' : 'col-span-6'}>
            {#if field.type === 'checkbox'}
              <label class="ins-check"><input type="checkbox" checked={config[field.key]} on:change={e => update(field.key, e.currentTarget.checked)} />{field.label}</label>
            {:else if field.type === 'select'}
              <label class="ins-label">{field.label}<select class="{ui.select}" value={config[field.key]} on:change={e => update(field.key, e.currentTarget.value)}>{#each field.options || [] as option, i}<option value={option}>{field.optionLabels?.[i] ?? option}</option>{/each}</select></label>
            {:else if field.type === 'color'}
              <HexColorControl label={field.label} value={config[field.key]} on:change={e => update(field.key, e.detail)} />
            {:else}
              <label class="ins-label">{field.label}<input type="number" class="{ui.input}" min={field.min} max={field.max} step={field.step} value={config[field.key]} on:input={e => { if (Number.isFinite(e.currentTarget.valueAsNumber)) update(field.key, e.currentTarget.valueAsNumber); }} /></label>
            {/if}
          </div>
        {/each}
      </div>
    </details>
  {/each}
</div>
