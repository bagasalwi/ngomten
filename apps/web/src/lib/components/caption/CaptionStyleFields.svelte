<script lang="ts">
  /**
   * "Gaya" for a caption: Nada (up to two chips; a third replaces the oldest), Panjang
   * (segmented, "Bawaan" = what the caption profile says) and Catatan tambahan (examples + field).
   * Used by the caption panel and by Profil caption ("Gaya awal di editor"); `footer` holds what
   * the caller does with it (remember, save).
   */
  import type { Snippet } from "svelte";
  import { CAPTION_LENGTHS, CAPTION_STYLE_NOTES_MAX, CAPTION_TONES, MAX_CAPTION_TONES, type CaptionStyle } from "@mokusocial/caption-engine/src/style";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import Icon from "$lib/components/Icon.svelte";

  let { style = $bindable(), disabled = false, idPrefix = "caption", hint = "", footer }: {
    style: CaptionStyle;
    disabled?: boolean;
    /** Keeps ids unique when two forms share a page. */
    idPrefix?: string;
    hint?: string;
    footer?: Snippet;
  } = $props();

  const LENGTH_CHOICES = [{ id: "", label: "Bawaan" }, ...CAPTION_LENGTHS] as const;
  const NOTE_EXAMPLES = [
    { label: "Berita cepat", text: "Fokus pada poin berita terbaru, berikan ringkasan penting, dan ajak audiens memberikan opini." },
    { label: "Ulasan sinema", text: "Bahas detail visual, atmosfer melankolis, dan refleksi filosofis terhadap karya." },
    { label: "Diskusi komunitas", text: "Tulis dengan gaya santai tapi kritis, soroti pro-kontra di komunitas." },
  ];

  function toggleTone(tone: CaptionStyle["tones"][number]) {
    const tones = style.tones.includes(tone) ? style.tones.filter((item) => item !== tone) : [...style.tones, tone].slice(-MAX_CAPTION_TONES);
    style = { ...style, tones };
  }
</script>

<div class="grid gap-4" role="group" aria-labelledby={`${idPrefix}-style-heading`}>
  <div class="grid gap-0.5">
    <span id={`${idPrefix}-style-heading`} class="text-sm font-semibold">Gaya</span>
    {#if hint}<span class="text-muted-foreground text-xs">{hint}</span>{/if}
  </div>

  <div class="grid gap-2">
    <div class="flex items-baseline justify-between gap-3">
      <span id={`${idPrefix}-tone-label`} class="text-sm font-medium">Nada</span>
      <span class="text-muted-foreground text-xs">Pilih sampai {MAX_CAPTION_TONES}</span>
    </div>
    <div class="flex flex-wrap gap-2" role="group" aria-labelledby={`${idPrefix}-tone-label`}>
      {#each CAPTION_TONES as tone (tone.id)}
        {@const on = style.tones.includes(tone.id)}
        <Button variant={on ? "secondary" : "outline"} size="sm" class={on ? "ring-foreground ring-1" : ""} aria-pressed={on} {disabled} onclick={() => toggleTone(tone.id)}>
          {#if on}<Icon name="check" size={13} />{/if}{tone.label}
        </Button>
      {/each}
    </div>
  </div>

  <div class="grid gap-2">
    <span id={`${idPrefix}-length-label`} class="text-sm font-medium">Panjang</span>
    <div class="seg" role="group" aria-labelledby={`${idPrefix}-length-label`}>
      {#each LENGTH_CHOICES as length (length.id)}
        <button type="button" aria-pressed={style.length === length.id} {disabled} onclick={() => (style = { ...style, length: length.id })}>{length.label}</button>
      {/each}
    </div>
  </div>

  <div class="grid gap-2">
    <Label for={`${idPrefix}-notes`}>Catatan tambahan</Label>
    <div class="flex flex-wrap gap-2" role="group" aria-label="Contoh catatan">
      {#each NOTE_EXAMPLES as example (example.label)}
        <Button variant="outline" size="sm" {disabled} onclick={() => (style = { ...style, notes: example.text })}><Icon name="plus" size={13} />{example.label}</Button>
      {/each}
    </div>
    <Textarea id={`${idPrefix}-notes`} rows={3} maxlength={CAPTION_STYLE_NOTES_MAX} value={style.notes} oninput={(event) => (style = { ...style, notes: event.currentTarget.value })} {disabled} placeholder="Misalnya: poin yang harus ditekankan, sapaan untuk pembaca, atau ajakan tertentu." />
  </div>

  {@render footer?.()}
</div>
