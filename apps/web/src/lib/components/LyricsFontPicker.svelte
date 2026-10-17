<script lang="ts">
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher, onMount } from "svelte";
  import { LYRICS_FONTS, lyricsCssFamily, lyricsFont } from "@mokusocial/template-engine";
  import { loadLyricsFonts } from "$lib/lyrics-fonts";
  /**
   * "Font lirik" picker with a live sample on the output's own first lyric line (Music and the
   * music layouts). Fonts are fetched only once chosen (the Japanese ones are about 1 MB per weight).
   */
  export let family: string;
  export let bold = true;
  export let color = "#FFFFFF";
  export let secondaryColor = "#F3F0E9";
  export let background = "#000000";
  export let sample: { text: string; romanized?: string } = { text: "夜に駆ける", romanized: "Yoru ni kakeru" };
  const dispatch = createEventDispatcher<{ change: string }>();
  $: font = lyricsFont(family);
  let mounted = false;
  onMount(() => { mounted = true; });
  $: if (mounted) loadLyricsFonts(font.family, [sample.text, sample.romanized || ""]);
</script>

<div class="ins-label lyrics-font">
  <label for="music-lyrics-font">Font lirik</label>
  <select id="music-lyrics-font" class="{ui.select}" value={font.family} aria-describedby="music-lyrics-font-hint" on:change={e => dispatch("change", e.currentTarget.value)}>
    {#each LYRICS_FONTS as option (option.family)}<option value={option.family}>{option.label}</option>{/each}
  </select>
  <span class="text-muted-foreground text-xs" id="music-lyrics-font-hint">{font.hint} Romaji dan terjemahan memakai font yang sama.</span>
  <div class="lyrics-font__sample" data-font={font.family} role="group" aria-label="Contoh tampilan lirik" style="font-family:{lyricsCssFamily(font.family)};font-weight:{bold ? 700 : 400};color:{color};background:{background}">
    <span class="lyrics-font__main">{sample.text}</span>
    {#if sample.romanized}<span class="lyrics-font__secondary" style="color:{secondaryColor}">{sample.romanized}</span>{/if}
  </div>
</div>

<style>
  .lyrics-font { margin-bottom: .75rem; }
  .lyrics-font select { min-height: 2.75rem; }
  .lyrics-font__sample {
    display: grid; gap: .15rem; padding: .75rem 1rem; border-radius: calc(var(--radius) * 0.8);
    border: 1px solid var(--border); text-align: center; overflow-wrap: anywhere;
  }
  .lyrics-font__main { font-size: 1.375rem; line-height: 1.35; }
  .lyrics-font__secondary { font-size: .875rem; font-weight: 400; }
</style>
