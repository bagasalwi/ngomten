<script lang="ts">
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher } from "svelte";
  import { MUSIC_LAYOUT_TEXT_LIMITS, THEME_LABELS, musicLayoutKind, resolveMusicLayout } from "@mokusocial/template-engine";
  import { musicLayoutSelection } from "$lib/music-layout-edit";
  import MusicLyricsPanel from "./MusicLyricsPanel.svelte";
  /**
   * Text panel of a music layout: the Music panel (song, Generate lirik, credit, sync, lyric
   * lines with romaji and hand-typed translations) plus the design's own texts.
   */
  export let value: Record<string, any>;
  export let outputId: string | undefined;
  export let save: () => Promise<void>;
  const dispatch = createEventDispatcher();
  $: c = resolveMusicLayout(value);
  $: kind = musicLayoutKind(c);
  const TITLE: Record<string, { label: string; hint: string; show: boolean; part: string }> = {
    "now-playing": { label: "Judul di pemutar (opsional)", hint: "Teks besar di bawah sampul. Kosongkan untuk memakai judul lagu.", show: true, part: "player" },
    "big-lyrics": { label: "Judul di pil lagu (opsional)", hint: "Teks di pil bawah. Kosongkan untuk memakai judul lagu.", show: true, part: "pill" },
    vinyl: { label: "Judul atas (opsional)", hint: "Judul besar di atas piringan, misalnya judul berita. Tulis **kata** untuk menyorot. Kosongkan untuk menyembunyikan.", show: true, part: "title" },
    "anime-credit": { label: "", hint: "", show: false, part: "credits" },
    "lyric-meaning": { label: "Judul (opsional)", hint: "Tulis **kata** untuk menebalkan. Kosongkan untuk \"Lagu (judul) dari (artis)\".", show: true, part: "header" },
  };
  $: title = TITLE[kind];
  function set(key: string, next: unknown) { dispatch("change", { ...value, [key]: next }); }
</script>

<MusicLyricsPanel {value} {outputId} {save} on:change cardTitleLabel={title.label} cardTitleHint={title.hint} showCardTitle={title.show} showBadge={false}
  focusPart={(part) => musicLayoutSelection.set(part === "lyrics" ? "lyrics" : title.part)}>
  <svelte:fragment slot="extra">
    {#if kind === "anime-credit"}
      <section class="ins-section" data-task="sumber" aria-labelledby="ml-credit-heading" on:focusin={() => musicLayoutSelection.set("credits")}>
        <div class="ins-heading"><h3 id="ml-credit-heading">Kredit anime</h3></div>
        <div class="ins-label">
          <span id="ml-theme-label">Label</span>
          <div class="seg ml-seg" role="group" aria-labelledby="ml-theme-label">
            {#each Object.entries(THEME_LABELS) as [key, label] (key)}
              <button type="button" aria-pressed={c.themeType === key} on:click={() => set("themeType", key)}>{label}</button>
            {/each}
          </div>
        </div>
        <label class="ins-label">Judul anime / seri
          <input type="text" class="{ui.input}" maxlength={MUSIC_LAYOUT_TEXT_LIMITS.seriesName} value={c.seriesName || ""} placeholder="Contoh: Steins;Gate 0" on:input={(e) => set("seriesName", e.currentTarget.value)} />
        </label>
        <div class="ins-label" on:focusin={() => musicLayoutSelection.set("tategaki")}>
          <label for="ml-original-title">Judul asli lagu (opsional)</label>
          <input id="ml-original-title" type="text" class="{ui.input}" maxlength={MUSIC_LAYOUT_TEXT_LIMITS.originalTitle} value={c.originalTitle || ""} placeholder={c.songTitle || "Contoh: ファティマ"} aria-describedby="ml-original-title-hint" on:input={(e) => set("originalTitle", e.currentTarget.value)} />
          <span class="text-muted-foreground text-xs" id="ml-original-title-hint">Ditulis vertikal di kanan. Kosongkan untuk memakai judul lagu.</span>
        </div>
      </section>
    {:else if kind === "lyric-meaning"}
      <section class="ins-section" data-task="lirik" aria-labelledby="ml-meaning-heading" on:focusin={() => musicLayoutSelection.set("header")}>
        <div class="ins-heading"><h3 id="ml-meaning-heading">Arti lirik</h3></div>
        <label class="ins-label">Badge
          <input type="text" class="{ui.input}" maxlength={MUSIC_LAYOUT_TEXT_LIMITS.badge} value={c.badge || ""} placeholder="Arti Lirik" on:input={(e) => set("badge", e.currentTarget.value)} />
        </label>
        <div class="ins-label" on:focusin={() => musicLayoutSelection.set("note")}>
          <label for="ml-note">Catatan (opsional)</label>
          <textarea id="ml-note" class="{ui.textarea}" rows="3" maxlength={MUSIC_LAYOUT_TEXT_LIMITS.note} value={c.note || ""} placeholder="Konteks adegan atau makna baris ini" aria-describedby="ml-note-hint" on:input={(e) => set("note", e.currentTarget.value)}></textarea>
          <span class="text-muted-foreground text-xs" id="ml-note-hint">Tampil di bawah lirik untuk output ini saja.</span>
        </div>
        <p class="text-muted-foreground text-xs mb-0">Arti tiap baris diketik sendiri di Baris lirik (kolom Terjemahan) dan muncul di kotak sorot saat baris dinyanyikan.</p>
      </section>
    {/if}
  </svelte:fragment>
</MusicLyricsPanel>

<style>
  .ml-seg { flex-wrap: wrap; }
  .ml-seg button { min-height: 2.75rem; }
</style>
