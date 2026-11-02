<script lang="ts">
  import TitleField from "./editor/TitleField.svelte";
  import HexColorControl from "./HexColorControl.svelte";
  import { ui } from "$lib/ui-classes";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { createEventDispatcher } from "svelte";
  import { CLEAN_REEL_LIMITS, CLEAN_REEL_SHAPES, LOGO_CHOICE_LABELS, cleanReelFrame, resolveCleanReel, type CleanReelShape } from "@mokusocial/template-engine";

  /**
   * Kutipan + Gambar as a reel (clean-reels.ts): its texts (category, quote with or without curly
   * marks, caption under the video, credit), the logo, the page colour and the video box. Every
   * block carries its rail task (data-task). The video position is per frame: 9:16 edits mediaTop,
   * 4:5 mediaTop45 (cleanReelFrame), so switching the frame keeps both layouts.
   */
  export let value: Record<string, any>;
  /** The caption's headline, offered with "Pakai" like on the other reels. */
  export let aiHeadline = "";
  /** The chosen media's stored size (Bentuk video "Asli" follows it). */
  export let media: { width?: number | null; height?: number | null } | null = null;
  const dispatch = createEventDispatcher<{ change: Record<string, any> }>();
  $: c = resolveCleanReel(value);
  $: frame = cleanReelFrame(value);
  $: top = Number(c[frame.topKey]);
  function set(patch: Record<string, unknown>) { dispatch("change", { ...value, ...patch }); }
  $: knownSize = Number(media?.width) > 0 && Number(media?.height) > 0;
  $: portrait = knownSize && Number(media?.height) > Number(media?.width);
  /** "Asli" for a vertical video also lifts the box, so the video is not tiny under the quote. */
  function setShape(shape: CleanReelShape) {
    set({ mediaShape: shape, ...(shape === "original" && portrait && top > frame.portraitTop ? { [frame.topKey]: frame.portraitTop } : {}) });
  }
  const LOGO_POSITIONS = [{ id: "left", label: "Kiri" }, { id: "center", label: "Tengah" }, { id: "right", label: "Kanan" }];
</script>

<section class="ins-section" data-task="kategori">
  <label for="clean-reel-category" class="ins-label">Kategori (opsional)
    <input id="clean-reel-category" type="text" maxlength="40" class={ui.input} value={value.category || ""} placeholder="Contoh: Kata Mereka" on:input={(event) => set({ category: event.currentTarget.value })} />
    <span class="text-muted-foreground text-xs">Label kecil di atas kutipan. Kosongkan kalau tidak perlu.</span>
  </label>
</section>

<section class="ins-section">
  <TitleField id="clean-reel-quote" label="Kutipan" rows={3} maxLength={220} value={value.headline || ""} onChange={(next) => set({ headline: next })}
    emphasis="huruf tebal" hint="Enter untuk baris baru. Pilih kata lalu Tebalkan, atau tulis **kata**." suggestion={aiHeadline} />
  <label class="ins-check" data-task="judul"><input type="checkbox" checked={c.quoteMarks} on:change={(event) => set({ quoteMarks: event.currentTarget.checked })} />Pakai tanda kutip (“ ”)</label>
  <label class="ins-label" data-task="judul" data-task-adv>
    <span class="ins-label-row"><span>Ukuran kutipan</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{c.headlineSize}px</span></span>
    <input type="range" class={ui.range} aria-label="Ukuran kutipan" min={CLEAN_REEL_LIMITS.headlineSize.min} max={CLEAN_REEL_LIMITS.headlineSize.max} step="2" value={c.headlineSize} on:input={(event) => set({ headlineSize: event.currentTarget.valueAsNumber })} />
    <span class="text-muted-foreground text-xs">Kutipan panjang mengecil sendiri supaya muat di atas video.</span>
  </label>
</section>

<section class="ins-section" data-task="teks">
  <label for="clean-reel-caption" class="ins-label">Keterangan di bawah video (opsional)
    <textarea id="clean-reel-caption" rows="2" maxlength="200" class={ui.textarea} value={value.subtitle || ""} placeholder="Contoh: Source : BLEACH TYBW Episode 10" on:input={(event) => set({ subtitle: event.currentTarget.value })}></textarea>
  </label>
</section>

<section class="ins-section" data-task="sumber">
  <label for="clean-reel-source" class="ins-label">Sumber / kredit (opsional)
    <input id="clean-reel-source" type="text" maxlength="80" class={ui.input} value={value.source || ""} placeholder="© Aki Hamaji / Houbunsha" on:input={(event) => set({ source: event.currentTarget.value })} />
  </label>
</section>

<section class="ins-section" data-task="logo">
  <label for="clean-reel-logo" class="ins-label">Logo
    <select id="clean-reel-logo" class={ui.select} value={c.logoVariant} on:change={(event) => set({ logoVariant: event.currentTarget.value })}>
      <option value="mokultur">{LOGO_CHOICE_LABELS.mokultur}</option>
      <option value="ngobrolin">{LOGO_CHOICE_LABELS.ngobrolin}</option>
      <option value="dual">{LOGO_CHOICE_LABELS.dual}</option>
      <option value="none">Tanpa logo</option>
    </select>
  </label>
  {#if c.logoVariant !== "none"}
    <div class="ins-label">
      <span id="clean-reel-logo-position">Posisi logo</span>
      <div class="seg" role="group" aria-labelledby="clean-reel-logo-position">
        {#each LOGO_POSITIONS as option (option.id)}
          <button type="button" aria-pressed={c.logoPosition === option.id} on:click={() => set({ logoPosition: option.id })}>{option.label}</button>
        {/each}
      </div>
    </div>
    <label class="ins-label">
      <span class="ins-label-row"><span>Ukuran logo</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(c.logoScale * 100)}%</span></span>
      <input type="range" class={ui.range} aria-label="Ukuran logo" min={CLEAN_REEL_LIMITS.logoScale.min} max={CLEAN_REEL_LIMITS.logoScale.max} step="0.05" value={c.logoScale} on:input={(event) => set({ logoScale: event.currentTarget.valueAsNumber })} />
    </label>
  {/if}
</section>

<section class="ins-section" data-task="warna">
  <HexColorControl label="Warna halaman" value={c.backgroundColor} on:change={(event) => set({ backgroundColor: event.detail })} />
</section>

<section class="ins-section" data-task="media">
  <div class="ins-heading"><h3>Kotak video</h3></div>
  <div class="ins-label">
    <span id="clean-reel-shape">Bentuk video</span>
    <div class="seg" role="group" aria-labelledby="clean-reel-shape">
      {#each CLEAN_REEL_SHAPES as option (option.id)}
        <button type="button" aria-pressed={c.mediaShape === option.id} on:click={() => setShape(option.id)}>{option.label}</button>
      {/each}
    </div>
    <span class="text-muted-foreground text-xs">
      {#if c.mediaShape === "16:9"}Selebar halaman, 16:9. Video dengan bentuk lain dipotong sesuai fokus.
      {:else if c.mediaShape === "original"}{knownSize ? `Mengikuti bentuk video (${media?.width} × ${media?.height}) tanpa dipotong, di tengah halaman.` : "Ukuran video belum diketahui; sementara tampil 16:9."}
      {:else}Atur tinggi kotak sendiri; video mengisi kotak sesuai fokus.{/if}
    </span>
  </div>
  <label class="ins-label">
    <span class="ins-label-row"><span>Posisi video (dari atas)</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(top)}px</span></span>
    <input type="range" class={ui.range} aria-label="Posisi video" min={CLEAN_REEL_LIMITS[frame.topKey].min} max={CLEAN_REEL_LIMITS[frame.topKey].max} step="10" value={top} on:input={(event) => set({ [frame.topKey]: event.currentTarget.valueAsNumber })} />
    <span class="text-muted-foreground text-xs">Kutipan selalu berada tepat di atas video, keterangan di bawahnya.{#if frame.height !== 1920} Posisi ini khusus 4:5; 9:16 menyimpan posisinya sendiri.{/if}</span>
  </label>
  {#if c.mediaShape === "free"}
  <label class="ins-label">
    <span class="ins-label-row"><span>Tinggi video</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(c.mediaHeight)}px</span></span>
    <input type="range" class={ui.range} aria-label="Tinggi video" min={CLEAN_REEL_LIMITS.mediaHeight.min} max={CLEAN_REEL_LIMITS.mediaHeight.max} step="8" value={c.mediaHeight} on:input={(event) => set({ mediaHeight: event.currentTarget.valueAsNumber })} />
    <span class="text-muted-foreground text-xs">512 px = 16:9 selebar halaman.</span>
  </label>
  {/if}
  {#if c.mediaShape !== "original" || !knownSize}
  <div class="ins-label">
    <span id="clean-reel-fit">Framing video</span>
    <div class="seg" role="group" aria-labelledby="clean-reel-fit">
      <button type="button" aria-pressed={c.mediaFit === "cover"} on:click={() => set({ mediaFit: "cover" })}>Isi penuh</button>
      <button type="button" aria-pressed={c.mediaFit === "contain"} on:click={() => set({ mediaFit: "contain" })}>Utuh</button>
    </div>
  </div>
  {#if c.mediaFit === "cover"}
    {#each [["mediaFocusX", "Fokus horizontal"], ["mediaFocusY", "Fokus vertikal"]] as [key, label] (key)}
      <label class="ins-label">
        <span class="ins-label-row"><span>{label}</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(Number(c[key]))}%</span></span>
        <input type="range" class={ui.range} aria-label={label} min="0" max="100" value={Number(c[key])} on:input={(event) => set({ [key]: event.currentTarget.valueAsNumber })} />
      </label>
    {/each}
  {/if}
  {/if}
  <label class="ins-label" data-task-adv>
    <span class="ins-label-row"><span>Sudut video</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(c.mediaRadius)}px</span></span>
    <input type="range" class={ui.range} aria-label="Sudut video" min={CLEAN_REEL_LIMITS.mediaRadius.min} max={CLEAN_REEL_LIMITS.mediaRadius.max} step="2" value={c.mediaRadius} on:input={(event) => set({ mediaRadius: event.currentTarget.valueAsNumber })} />
  </label>
  <label class="ins-label" data-task-adv>
    <span class="ins-label-row"><span>Garis bingkai</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(c.mediaBorder)}px</span></span>
    <input type="range" class={ui.range} aria-label="Garis bingkai" min={CLEAN_REEL_LIMITS.mediaBorder.min} max={CLEAN_REEL_LIMITS.mediaBorder.max} step="1" value={c.mediaBorder} on:input={(event) => set({ mediaBorder: event.currentTarget.valueAsNumber })} />
  </label>
</section>
