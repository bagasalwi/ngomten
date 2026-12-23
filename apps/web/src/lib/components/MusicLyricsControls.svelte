<script lang="ts">
  import SizeField from "./editor/SizeField.svelte";
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher } from "svelte";
  import { MUSIC_LYRICS_FIELDS, resolveMusicLyrics } from "@ngomten/template-engine";
  import { cardReelsPartForGroup, musicSelection } from "$lib/card-reels-edit";
  import { taskForGroup } from "$lib/editor-tasks";
  import DesignField from "./DesignField.svelte";
  import DesignBrandFields from "./editor/DesignBrandFields.svelte";
  import { footerIsText, isBrandField } from "$lib/brand-parts";
  import { useWorkspaceBrand } from "$lib/workspace-brand";
  import LyricsFontPicker from "./LyricsFontPicker.svelte";
  import Icon from "./Icon.svelte";
  export let value: Record<string, any>;
  /** "media": video framing + media fields; "style": lyrics look and song card design. */
  export let section: "media" | "style" = "style";
  const dispatch = createEventDispatcher();
  const workspaceBrand = useWorkspaceBrand();
  $: config = resolveMusicLyrics(value);
  $: fields = MUSIC_LYRICS_FIELDS.filter(f => !isBrandField(f, footerIsText(config.footerType, $workspaceBrand)) && (section === "media" ? f.group === "Media" : f.group !== "Media"));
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
      <SizeField label="Kekuatan blur latar" value={config.blurIntensity} min={0} max={40} onchange={(next) => update('blurIntensity', next)} />
    {/if}
    <SizeField label="Ukuran video" value={config.mediaScale} min={0.35} max={2} step={0.05} unit="%" factor={100} onchange={(next) => update('mediaScale', next)} />
    <SizeField label="Posisi horizontal" value={config.mediaOffsetX} min={-540} max={540} step={5} signed onchange={(next) => update('mediaOffsetX', next)} />
    <SizeField label="Posisi vertikal" value={config.mediaOffsetY} min={-960} max={960} step={5} signed onchange={(next) => update('mediaOffsetY', next)} />
    <p class="text-muted-foreground text-xs">Atau geser video, lirik, kartu, dan logo langsung di pratinjau.</p>
  </section>
{/if}

<div class="ins-section">
  {#if section === "style"}
    <div class="ins-heading"><h3>Gaya lirik &amp; kartu lagu</h3></div>
    <DesignBrandFields fields={MUSIC_LYRICS_FIELDS} {config} side onpatch={patch} onpart={(group) => musicSelection.set(cardReelsPartForGroup(group))} />
  {/if}
  {#each groups as group}
    <!-- Focusing a field selects the element it sizes in the preview. -->
    <details class="ins-details" open={group === 'Lirik' || group === 'Media'} data-task={taskForGroup(group)} data-task-adv on:focusin={() => musicSelection.set(cardReelsPartForGroup(group))}>
      <summary>{group}</summary>
      {#if group === "Lirik"}
        <LyricsFontPicker family={config.lyricsFontFamily} bold={config.lyricsBold} color={config.lyricsTextColor} secondaryColor={config.lyricsSecondaryColor} background={config.mediaBg} sample={sampleLine} on:change={e => update("lyricsFontFamily", e.detail)} />
      {/if}
      <div class="grid grid-cols-12 gap-x-2 gap-y-2">
        {#each fields.filter(f => f.group === group) as field (field.key)}
          <DesignField {field} value={config[field.key]} onchange={(next) => update(field.key, next)} />
        {/each}
      </div>
    </details>
  {/each}
</div>
