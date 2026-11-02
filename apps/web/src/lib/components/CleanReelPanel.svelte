<script lang="ts">
  import TitleField from "./editor/TitleField.svelte";
  import HexColorControl from "./HexColorControl.svelte";
  import { ui } from "$lib/ui-classes";
  import { badgeVariants } from "$lib/components/ui/badge/index.js";
  import { createEventDispatcher } from "svelte";
  import { CLEAN_REEL_LIMITS, LOGO_CHOICE_LABELS, resolveCleanReel } from "@mokusocial/template-engine";

  /**
   * Kutipan + Gambar as a reel (clean-reels.ts): its texts (category, quote with or without curly
   * marks, caption under the video, credit), the logo, the page colour and the video box. Every
   * block carries its rail task (data-task).
   */
  export let value: Record<string, any>;
  /** The caption's headline, offered with "Pakai" like on the other reels. */
  export let aiHeadline = "";
  const dispatch = createEventDispatcher<{ change: Record<string, any> }>();
  $: c = resolveCleanReel(value);
  function set(patch: Record<string, unknown>) { dispatch("change", { ...value, ...patch }); }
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
  <label class="ins-label">
    <span class="ins-label-row"><span>Posisi video (dari atas)</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(c.mediaTop)}px</span></span>
    <input type="range" class={ui.range} aria-label="Posisi video" min={CLEAN_REEL_LIMITS.mediaTop.min} max={CLEAN_REEL_LIMITS.mediaTop.max} step="10" value={c.mediaTop} on:input={(event) => set({ mediaTop: event.currentTarget.valueAsNumber })} />
    <span class="text-muted-foreground text-xs">Kutipan selalu berada tepat di atas video, keterangan di bawahnya.</span>
  </label>
  <label class="ins-label">
    <span class="ins-label-row"><span>Tinggi video</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(c.mediaHeight)}px</span></span>
    <input type="range" class={ui.range} aria-label="Tinggi video" min={CLEAN_REEL_LIMITS.mediaHeight.min} max={CLEAN_REEL_LIMITS.mediaHeight.max} step="8" value={c.mediaHeight} on:input={(event) => set({ mediaHeight: event.currentTarget.valueAsNumber })} />
    <span class="text-muted-foreground text-xs">512 px = 16:9 selebar halaman.</span>
  </label>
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
  <label class="ins-label" data-task-adv>
    <span class="ins-label-row"><span>Sudut video</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(c.mediaRadius)}px</span></span>
    <input type="range" class={ui.range} aria-label="Sudut video" min={CLEAN_REEL_LIMITS.mediaRadius.min} max={CLEAN_REEL_LIMITS.mediaRadius.max} step="2" value={c.mediaRadius} on:input={(event) => set({ mediaRadius: event.currentTarget.valueAsNumber })} />
  </label>
  <label class="ins-label" data-task-adv>
    <span class="ins-label-row"><span>Garis bingkai</span><span class={badgeVariants({ variant: "secondary", class: "tabular-nums" })}>{Math.round(c.mediaBorder)}px</span></span>
    <input type="range" class={ui.range} aria-label="Garis bingkai" min={CLEAN_REEL_LIMITS.mediaBorder.min} max={CLEAN_REEL_LIMITS.mediaBorder.max} step="1" value={c.mediaBorder} on:input={(event) => set({ mediaBorder: event.currentTarget.valueAsNumber })} />
  </label>
</section>
