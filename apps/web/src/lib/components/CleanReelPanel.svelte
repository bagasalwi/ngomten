<script lang="ts">
  import SizeField from "./editor/SizeField.svelte";
  import LogoField from "./editor/LogoField.svelte";
  import { logoChoices } from "$lib/brand-parts";
  import TitleField from "./editor/TitleField.svelte";
  import HexColorControl from "./HexColorControl.svelte";
  import { ui } from "$lib/ui-classes";
  import { createEventDispatcher } from "svelte";
  import { CLEAN_REEL_LIMITS, CLEAN_REEL_SHAPES, cleanReelFrame, resolveCleanReel, type CleanReelShape } from "@ngomten/template-engine";

  /**
   * Kutipan + Gambar as a reel (clean-reels.ts): its texts (category, quote with or without curly
   * marks, caption under the video, credit), the logo, the page colour and the video box. Every
   * block carries its rail task (data-task). The video position is per frame: 9:16 edits mediaTop,
   * 4:5 mediaTop45 (cleanReelFrame), so switching the frame keeps both layouts.
   */
  const LOGO_CHOICES = logoChoices("dual", "mokultur", "ngobrolin", "none");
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
  <SizeField label="Ukuran kutipan" value={c.headlineSize} min={CLEAN_REEL_LIMITS.headlineSize.min} max={CLEAN_REEL_LIMITS.headlineSize.max} step={2} hint="Kutipan panjang mengecil sendiri supaya muat di atas video." data-task="judul" data-task-adv onchange={(next) => set({ headlineSize: next })} />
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
  <LogoField choices={LOGO_CHOICES} choice={c.logoVariant} onchoice={(logoVariant) => set({ logoVariant })}
    size={{ value: c.logoScale, min: CLEAN_REEL_LIMITS.logoScale.min, max: CLEAN_REEL_LIMITS.logoScale.max, step: 0.05, factor: 100 }} onsize={(logoScale) => set({ logoScale })}
    position={c.logoPosition} onposition={(logoPosition) => set({ logoPosition })} />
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
  <SizeField label="Posisi video (dari atas)" name="Posisi video" value={top} min={CLEAN_REEL_LIMITS[frame.topKey].min} max={CLEAN_REEL_LIMITS[frame.topKey].max} step={10} hint={`Kutipan selalu berada tepat di atas video, keterangan di bawahnya.${frame.height !== 1920 ? " Posisi ini khusus 4:5; 9:16 menyimpan posisinya sendiri." : ""}`} onchange={(next) => set({ [frame.topKey]: next })} />
  {#if c.mediaShape === "free"}
  <SizeField label="Tinggi video" value={c.mediaHeight} min={CLEAN_REEL_LIMITS.mediaHeight.min} max={CLEAN_REEL_LIMITS.mediaHeight.max} step={8} hint="512 px = 16:9 selebar halaman." onchange={(next) => set({ mediaHeight: next })} />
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
      <SizeField label={label} value={Number(c[key])} min={0} max={100} unit="%" onchange={(next) => set({ [key]: next })} />
    {/each}
  {/if}
  {/if}
  <SizeField label="Sudut video" value={c.mediaRadius} min={CLEAN_REEL_LIMITS.mediaRadius.min} max={CLEAN_REEL_LIMITS.mediaRadius.max} step={2} data-task-adv onchange={(next) => set({ mediaRadius: next })} />
  <SizeField label="Garis bingkai" value={c.mediaBorder} min={CLEAN_REEL_LIMITS.mediaBorder.min} max={CLEAN_REEL_LIMITS.mediaBorder.max} data-task-adv onchange={(next) => set({ mediaBorder: next })} />
</section>
