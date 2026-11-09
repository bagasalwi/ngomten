<script lang="ts">
  /**
   * "Ubah per bagian": a field per part of the caption (Judul, Pembuka, Isi, Data karya, Ajakan,
   * Hak cipta, Penafian, Hashtag), "Tulis ulang" on the prose parts (chips or own words, one short
   * AI call each, with Kembalikan), the copy-paste text rendered live underneath, and "Teks penuh"
   * for the whole caption in one field. The state lives in CaptionPanelState (survives tasks).
   */
  import { REWRITE_PRESETS, REWRITE_INSTRUCTION_MAX, captionPartNotes, partLabel, type CaptionFieldKey, type RewritablePart } from "@mokusocial/caption-engine/src/parts";
  import { SOCIAL_LIMITS } from "@mokusocial/shared/src/social-limits";
  import type { CaptionPanelState } from "$lib/caption-panel.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import Icon from "$lib/components/Icon.svelte";

  let { panel, onSave }: { panel: CaptionPanelState; onSave: () => void } = $props();

  const IG_MAX = SOCIAL_LIMITS.instagram.caption.maxLength;
  let openRewrite = $state<RewritablePart | null>(null);
  let instruction = $state("");

  const edit = $derived(panel.edit);
  const draft = $derived(panel.editDraft);
  const notes = $derived(draft ? captionPartNotes(draft) : {});
  const length = $derived(edit?.mode === "text" ? edit.text.length : draft?.renderedCaption.length ?? 0);

  const PROSE: { key: RewritablePart; rows: number; hint: string }[] = [
    { key: "hook", rows: 3, hint: "Paragraf pertama, yang terbaca di feed." },
    { key: "body", rows: 5, hint: "Penjelasan singkat, boleh 1–2 paragraf." },
  ];
  const META: { key: CaptionFieldKey; label: string }[] = [
    { key: "title", label: "Anime/Film (judul karya)" }, { key: "studio", label: "Studio" }, { key: "genreStatus", label: "Genre/Status" }, { key: "release", label: "Rilis" },
  ];

  function toggleRewrite(part: RewritablePart) {
    openRewrite = openRewrite === part ? null : part;
    instruction = "";
  }

  function rewriteWithOwnWords(event: SubmitEvent, part: RewritablePart) {
    event.preventDefault();
    if (instruction.trim()) void panel.rewrite(part, "", instruction);
  }

  const value = (key: CaptionFieldKey) => edit?.fields[key] ?? "";
  const rewriteErrorFor = (part: RewritablePart) => (panel.rewriteError && panel.rewriteError.part === part ? panel.rewriteError.message : "");
  const onField = (key: CaptionFieldKey) => (event: Event) => panel.setField(key, (event.currentTarget as HTMLInputElement | HTMLTextAreaElement).value);
</script>

{#snippet head(key: CaptionFieldKey, label: string, rewritable: RewritablePart | null)}
  <div class="flex min-h-8 items-center justify-between gap-2">
    <Label for={`caption-part-${key}`}>{label}</Label>
    {#if rewritable}
      <Button variant="ghost" size="sm" class="-me-2" aria-expanded={openRewrite === rewritable} aria-controls={`caption-rewrite-${rewritable}`} disabled={panel.saving} onclick={() => toggleRewrite(rewritable)}>
        <Icon name="sparkles" size={14} />Tulis ulang
      </Button>
    {/if}
  </div>
{/snippet}

{#snippet rewrite(part: RewritablePart)}
  {@const busy = panel.rewriting !== null || panel.saving}
  {#if openRewrite === part}
    <div id={`caption-rewrite-${part}`} class="bg-muted/40 grid gap-2 rounded-lg border p-2.5" role="group" aria-label={`Tulis ulang ${partLabel(part)}`}>
      <div class="flex flex-wrap gap-1.5">
        {#each REWRITE_PRESETS as preset (preset.id)}
          <Button variant="outline" size="sm" disabled={busy} onclick={() => panel.rewrite(part, preset.id)}>{preset.label}</Button>
        {/each}
      </div>
      <form class="flex gap-2" onsubmit={(event) => rewriteWithOwnWords(event, part)}>
        <Input aria-label={`Arahan untuk ${partLabel(part)}`} class="h-8 min-w-0 flex-1" placeholder="Arahan sendiri, mis. sebut nama sutradaranya" maxlength={REWRITE_INSTRUCTION_MAX} bind:value={instruction} disabled={busy} />
        <Button type="submit" variant="outline" size="sm" disabled={busy || !instruction.trim()}>Tulis</Button>
      </form>
    </div>
  {/if}
  {#if panel.rewriting === part}
    <p class="text-muted-foreground inline-flex items-center gap-1.5 text-xs" role="status"><Icon name="loader" size={13} class="animate-spin" />Menulis ulang {partLabel(part).toLowerCase()}…</p>
  {:else if rewriteErrorFor(part)}
    <p class="text-destructive text-xs" role="alert">{rewriteErrorFor(part)}</p>
  {:else if edit?.undo[part] !== undefined}
    <p class="text-muted-foreground text-xs" role="status">Ditulis ulang oleh AI. <button type="button" class="text-foreground underline underline-offset-4" onclick={() => panel.undoRewrite(part)}>Kembalikan</button></p>
  {/if}
{/snippet}

{#if edit && draft}
  <div class="grid gap-4">
    <div class="seg" role="group" aria-label="Cara mengubah caption">
      <button type="button" aria-pressed={edit.mode === "parts"} onclick={() => panel.setMode("parts")}>Per bagian</button>
      <button type="button" aria-pressed={edit.mode === "text"} onclick={() => panel.setMode("text")}>Teks penuh</button>
    </div>

    {#if edit.mode === "parts"}
      <div class="grid gap-1.5">
        {@render head("headline", "Judul", "headline")}
        <Input id="caption-part-headline" value={value("headline")} oninput={onField("headline")} />
        <p class="text-muted-foreground text-xs">Jadi judul konten dan desain; tidak ikut di teks unggahan.</p>
        {@render rewrite("headline")}
      </div>

      {#each PROSE as part (part.key)}
        <div class="grid gap-1.5">
          {@render head(part.key, partLabel(part.key), part.key)}
          <Textarea id={`caption-part-${part.key}`} rows={part.rows} value={value(part.key)} oninput={onField(part.key)} />
          {#if notes[part.key]}<p class="text-xs text-amber-700 dark:text-amber-400">{notes[part.key]}</p>{:else}<p class="text-muted-foreground text-xs">{part.hint}</p>{/if}
          {@render rewrite(part.key)}
        </div>
      {/each}

      <details class="group rounded-lg border">
        <summary class="flex min-h-11 cursor-pointer list-none items-center gap-1.5 px-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
          <Icon name="chevron-right" size={15} class="shrink-0 transition-transform group-open:rotate-90" />Data karya
          <span class="text-muted-foreground ms-auto min-w-0 truncate text-xs font-normal">{draft.metadata.title || "Belum diisi"}</span>
        </summary>
        <div class="grid gap-3 px-3 pb-3">
          <p class="text-muted-foreground text-xs">Terisi dari fakta terverifikasi bila ada. Kosong ditulis “TBA”.</p>
          {#each META as field (field.key)}
            <div class="grid gap-1.5">
              <Label for={`caption-part-${field.key}`}>{field.label}</Label>
              <Input id={`caption-part-${field.key}`} value={value(field.key)} oninput={onField(field.key)} />
            </div>
          {/each}
        </div>
      </details>

      <div class="grid gap-1.5">
        {@render head("engagement", "Ajakan", "engagement")}
        <Textarea id="caption-part-engagement" rows={2} value={value("engagement")} oninput={onField("engagement")} />
        <p class="text-muted-foreground text-xs">Pertanyaan untuk pembaca.</p>
        {@render rewrite("engagement")}
      </div>

      <div class="grid gap-1.5">
        <Label for="caption-part-copyright">Hak cipta</Label>
        <Textarea id="caption-part-copyright" rows={2} value={value("copyright")} oninput={onField("copyright")} placeholder="© Pemegang hak" />
        <p class="text-muted-foreground text-xs">Satu baris per pemegang hak, diawali ©. Kosongkan bila belum pasti.</p>
      </div>

      <div class="grid gap-1.5">
        <Label for="caption-part-disclaimer">Penafian</Label>
        <Input id="caption-part-disclaimer" value={value("disclaimer")} oninput={onField("disclaimer")} />
        <p class="text-muted-foreground text-xs">Kalimat tetap dari profil caption.</p>
      </div>

      <div class="grid gap-1.5">
        <div class="flex items-baseline justify-between gap-2">
          <Label for="caption-part-hashtags">Hashtag</Label>
          <span class={["text-xs tabular-nums", draft.hashtags.length === 5 ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400"]}>{draft.hashtags.length}/5</span>
        </div>
        <Input id="caption-part-hashtags" value={value("hashtags")} oninput={onField("hashtags")} autocapitalize="off" spellcheck={false} />
        <p class={["text-xs", notes.hashtags ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"]}>{notes.hashtags || "Huruf kecil, dipisah spasi; # ditambahkan sendiri."}</p>
      </div>

      <section class="grid gap-1.5" aria-label="Pratinjau teks unggahan">
        <div class="flex items-baseline justify-between gap-2">
          <span class="text-sm font-medium">Teks unggahan</span>
          <span class={["text-xs tabular-nums", length > IG_MAX ? "text-destructive" : "text-muted-foreground"]}>{length.toLocaleString("id-ID")}/{IG_MAX.toLocaleString("id-ID")}</span>
        </div>
        <p class="bg-muted text-foreground rounded-xl border p-3 text-sm leading-relaxed break-words whitespace-pre-wrap" aria-live="polite">{draft.renderedCaption}</p>
      </section>
    {:else}
      <div class="grid gap-1.5">
        <div class="flex items-baseline justify-between gap-2">
          <Label for="caption-full-text">Isi caption</Label>
          <span class={["text-xs tabular-nums", length > IG_MAX ? "text-destructive" : "text-muted-foreground"]}>{length.toLocaleString("id-ID")}/{IG_MAX.toLocaleString("id-ID")}</span>
        </div>
        <Textarea id="caption-full-text" rows={16} class="text-sm leading-relaxed" value={edit.text} oninput={(event) => panel.setText(event.currentTarget.value)} />
        <p class="text-muted-foreground text-xs">Dibaca lagi per bagian saat disimpan atau saat kembali ke Per bagian. Judul tetap: {draft.headline || "belum ada"}.</p>
      </div>
    {/if}

    {#if panel.saveError}
      <Alert.Root variant="destructive"><Icon name="x-circle" /><Alert.Title>Caption belum tersimpan</Alert.Title><Alert.Description>{panel.saveError} Perubahan Anda masih di sini.</Alert.Description></Alert.Root>
    {/if}

    <div class="bg-card sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-2 border-t px-1 pt-3 pb-1">
      {#if panel.dirty}<span class="text-muted-foreground me-auto inline-flex items-center gap-1.5 text-xs"><span class="size-2 rounded-full bg-amber-500" aria-hidden="true"></span>Belum disimpan</span>{/if}
      <Button variant="ghost" size="sm" disabled={panel.saving} onclick={() => panel.cancelEdit()}>Batal</Button>
      <Button size="sm" disabled={panel.saving || panel.rewriting !== null} onclick={onSave}>
        {#if panel.saving}<Icon name="loader" class="animate-spin" />Menyimpan…{:else}Simpan<span class="max-sm:hidden">perubahan</span>{/if}
      </Button>
    </div>
  </div>
{/if}
