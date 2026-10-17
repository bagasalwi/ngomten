<script lang="ts">
  import { buttonVariants } from "$lib/components/ui/button/index.js";
  import { ui } from "$lib/ui-classes";
  import { highlightSelection } from "$lib/highlight-selection";
  import { createEventDispatcher } from "svelte";
  import { HIGHLIGHT_TEXT_LIMITS } from "@mokusocial/template-engine";
  import { capitalizeWords } from "$lib/text";
  import Icon from "./Icon.svelte";

  /** Teks tab of the Highlight template: headline (one box per line) and the artist/song label. */
  export let value: Record<string, any>;
  export let outputId: string | undefined = undefined;
  /** Caption headline from the AI caption, offered with "Pakai". */
  export let aiHeadline = "";
  const dispatch = createEventDispatcher();
  let headlineInput: HTMLTextAreaElement;
  let suggesting = false;
  let suggestion: { line1: string; line2: string; source: string } | null = null;
  let suggestMessage = "";

  function update(next: Record<string, unknown>) { dispatch("change", { ...value, ...next }); }

  function toggleBold() {
    const text = value.headline || "";
    const start = headlineInput?.selectionStart ?? text.length, end = headlineInput?.selectionEnd ?? text.length;
    update({ headline: start !== end ? `${text.slice(0, start)}**${text.slice(start, end)}**${text.slice(end)}` : `${text} **teks tebal**` });
  }

  async function suggestLabel() {
    if (!outputId || suggesting) return;
    suggesting = true;
    suggestMessage = "";
    suggestion = null;
    try {
      const response = await fetch(`/api/outputs/${outputId}/label-suggest`, { method: "POST" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || body.message || "Saran label gagal dimuat.");
      suggestion = body.suggestion || null;
      if (!suggestion) suggestMessage = body.message || "Lagu belum dikenali. Ketik label secara manual.";
    } catch (error) {
      suggestMessage = error instanceof Error ? error.message : "Saran label gagal dimuat.";
    } finally {
      suggesting = false;
    }
  }
  $: suggestionShown = suggestion && (suggestion.line1 !== value.labelLine1 || suggestion.line2 !== value.labelLine2);
</script>

<section class="ins-section" aria-labelledby="hl-headline-heading" on:focusin={() => highlightSelection.set("headline")}>
  <div class="ins-heading">
    <h3 id="hl-headline-heading">Judul</h3>
    <span class="flex gap-2">
      <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" title="Besarkan huruf awal setiap kata" on:click={() => update({ headline: capitalizeWords(value.headline || "") })}>Aa Kapital</button>
      <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" title="Tebalkan kata yang dipilih dengan **kata**" on:click={toggleBold}><strong>B</strong> Tebalkan</button>
    </span>
  </div>
  <textarea bind:this={headlineInput} rows="3" aria-labelledby="hl-headline-heading" class="{ui.textarea} font-semibold" maxlength={HIGHLIGHT_TEXT_LIMITS.headline}
    value={value.headline || ""} on:input={e => update({ headline: e.currentTarget.value })}
    placeholder={"Contoh:\nSalah Satu Lagu Terbaik\nTHIS IS SO PEAK 🔥"}></textarea>
  <p class="text-muted-foreground text-xs">Setiap baris tampil di kotak sendiri. Tekan Enter untuk baris baru; tulis **kata** untuk menebalkan.</p>
  {#if aiHeadline && aiHeadline !== value.headline}
    <button type="button" class={buttonVariants({ variant: "outline", class: "h-auto min-h-11 w-full justify-between py-2 text-start whitespace-normal ins-suggestion" })} on:click={() => update({ headline: aiHeadline })}>
      <span>Saran AI: {aiHeadline}</span><strong>Pakai</strong>
    </button>
  {/if}
</section>

<section class="ins-section" aria-labelledby="hl-label-heading" on:focusin={() => highlightSelection.set("label")}>
  <div class="ins-heading">
    <h3 id="hl-label-heading">Label di video</h3>
    <button type="button" class="{buttonVariants({ variant: "outline", size: "sm" })}" disabled={!outputId || suggesting} on:click={suggestLabel} title="Kenali artis dan judul lagu dari sumber, caption, dan audio">
      <Icon name="sparkles" size={14} />{suggesting ? "Mencari…" : "Saran AI"}
    </button>
  </div>
  <label class="ins-label">Baris 1 · artis
    <input type="text" class="{ui.input} font-semibold" maxlength={HIGHLIGHT_TEXT_LIMITS.labelLine1} value={value.labelLine1 || ""} on:input={e => update({ labelLine1: e.currentTarget.value })} placeholder="Contoh: Frederic" />
  </label>
  <label class="ins-label">Baris 2 · lagu
    <input type="text" class="{ui.input} font-semibold" maxlength={HIGHLIGHT_TEXT_LIMITS.labelLine2} value={value.labelLine2 || ""} on:input={e => update({ labelLine2: e.currentTarget.value })} placeholder="Contoh: Oddloop" />
  </label>
  {#if suggestionShown && suggestion}
    <button type="button" class={buttonVariants({ variant: "outline", class: "h-auto min-h-11 w-full justify-between py-2 text-start whitespace-normal ins-suggestion" })} on:click={() => { if (suggestion) update({ labelLine1: suggestion.line1, labelLine2: suggestion.line2 }); }}>
      <span>Saran AI: {suggestion.line1} · {suggestion.line2}</span><strong>Pakai</strong>
    </button>
    {#if suggestion.source === "heuristic"}<p class="text-muted-foreground text-xs">Ditebak dari judul sumber. Periksa sebelum dipakai.</p>{/if}
  {/if}
  {#if suggestMessage}<p class="text-muted-foreground text-xs" role="status">{suggestMessage}</p>{/if}
  <p class="text-muted-foreground text-xs">Label tampil di pojok kiri atas video selama klip. Kosongkan kedua baris untuk menyembunyikannya.</p>
</section>
