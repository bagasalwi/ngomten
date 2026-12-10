<script lang="ts" module>
  import type { CaptionAddressId, CaptionToneId } from "$lib/caption-voice";

  /** The caption step's draft. `hashtags` is the text as typed; `manualFooter`: the profile's footer was written by hand. */
  export interface CaptionDraft {
    tone: CaptionToneId | null;
    address: CaptionAddressId;
    hashtags: string;
    manualFooter: boolean;
    closing: string;
    language: string;
    example: string;
  }
</script>

<script lang="ts">
  /**
   * Siapkan workspace → Caption: how the AI writes this workspace's captions, as a few plain
   * choices (tone, how readers are addressed, fixed hashtags, closing line, language) and one
   * optional example. A style written by hand on Profil caption shows as "Seperti sekarang" and
   * stays until another tone is picked.
   */
  import { tick } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { CAPTION_ADDRESSES, CAPTION_TONES, CAPTION_VOICE_LANGUAGES, CAPTION_VOICE_LIMITS, MAX_FIXED_HASHTAGS, parseHashtags } from "$lib/caption-voice";
  import { cn } from "$lib/utils.js";

  let { draft = $bindable(), manualStyle }: { draft: CaptionDraft; manualStyle: string } = $props();

  const toneChoices = $derived([
    ...(manualStyle ? [{ id: "manual", label: "Seperti sekarang", hint: "Gaya yang ditulis di Profil caption." }] : []),
    ...CAPTION_TONES.map((tone) => ({ id: tone.id as string, label: tone.label, hint: tone.hint })),
  ]);
  const selectedTone = $derived(draft.tone ?? "manual");
  const chooseTone = (id: string) => { draft = { ...draft, tone: id === "manual" ? null : (id as CaptionToneId) }; };
  const tags = $derived(parseHashtags(draft.hashtags));

  /** A fixed sample in the chosen voice (not AI output), so the choices read as a caption. */
  const sample = $derived.by(() => {
    const tone = draft.tone ?? "netral";
    const who = draft.address === "none" ? "" : CAPTION_ADDRESSES.find((item) => item.id === draft.address)?.label ?? "";
    const Who = who && who[0].toUpperCase() + who.slice(1);
    const line = tone === "santai"
      ? `Akhirnya rilis juga! ${who ? `${Who} udah bisa nonton trailernya sekarang.` : "Trailernya udah bisa ditonton sekarang."}`
      : tone === "formal"
        ? `Cuplikan resmi telah dirilis. ${who ? `${Who} dapat menyaksikannya mulai hari ini.` : "Cuplikan dapat disaksikan mulai hari ini."}`
        : `Trailer resminya sudah rilis. ${who ? `${Who} bisa menontonnya sekarang.` : "Trailernya bisa ditonton sekarang."}`;
    return { line, tags: [...tags, "#trailer"].slice(0, 5).join(" ") };
  });

  function radioKeys(event: KeyboardEvent, ids: string[], selected: string, choose: (id: string) => void) {
    const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp", "Home", "End"];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const at = Math.max(0, ids.indexOf(selected));
    const next = event.key === "Home" ? 0 : event.key === "End" ? ids.length - 1 : (at + (["ArrowRight", "ArrowDown"].includes(event.key) ? 1 : -1) + ids.length) % ids.length;
    choose(ids[next]);
    const group = event.currentTarget as HTMLElement;
    void tick().then(() => group.querySelectorAll<HTMLElement>("[role=radio]")[next]?.focus());
  }
  const card = (active: boolean) => cn(
    "bg-card focus-visible:ring-ring/50 grid gap-1 rounded-xl border p-3 text-start transition-[border-color,box-shadow] outline-none focus-visible:ring-[3px]",
    active ? "border-foreground/80 shadow-sm" : "hover:border-foreground/30",
  );
  const hint = "text-muted-foreground text-xs";
</script>

<div class="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
  <div class="grid min-w-0 gap-5">
    <div class="grid gap-2">
      <span class="text-sm font-medium" id="setup-tone">Gaya bahasa</span>
      <div class={cn("grid gap-2", toneChoices.length > 3 ? "grid-cols-2 sm:grid-cols-4" : "sm:grid-cols-3")} role="radiogroup" aria-labelledby="setup-tone" tabindex="-1"
        onkeydown={(event) => radioKeys(event, toneChoices.map((choice) => choice.id), selectedTone, chooseTone)}>
        {#each toneChoices as choice (choice.id)}
          {@const active = selectedTone === choice.id}
          <button type="button" role="radio" aria-checked={active} tabindex={active ? 0 : -1} class={card(active)} onclick={() => chooseTone(choice.id)} data-testid={`setup-tone-${choice.id}`}>
            <span class="text-sm font-medium">{choice.label}</span>
            <span class={hint}>{choice.hint}</span>
          </button>
        {/each}
      </div>
      {#if selectedTone === "manual"}<p class={cn(hint, "line-clamp-2")} title={manualStyle}>Sekarang: “{manualStyle}”</p>{/if}
    </div>

    <div class="grid gap-2">
      <span class="text-sm font-medium" id="setup-address">Sapaan untuk pembaca</span>
      <div class="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="setup-address" tabindex="-1"
        onkeydown={(event) => radioKeys(event, CAPTION_ADDRESSES.map((item) => item.id), draft.address, (id) => (draft = { ...draft, address: id as CaptionAddressId }))}>
        {#each CAPTION_ADDRESSES as item (item.id)}
          {@const active = draft.address === item.id}
          <button type="button" role="radio" aria-checked={active} tabindex={active ? 0 : -1} disabled={draft.tone === null}
            class={cn("focus-visible:ring-ring/50 rounded-full border px-3 py-1.5 text-sm outline-none focus-visible:ring-[3px] disabled:opacity-50", active ? "border-foreground/80 bg-foreground text-background" : "hover:border-foreground/30")}
            onclick={() => (draft = { ...draft, address: item.id })}>{item.label}</button>
        {/each}
      </div>
      {#if draft.tone === null}<span class={hint}>Pilih gaya bahasa dulu untuk mengatur sapaan.</span>{/if}
    </div>

    <div class="grid gap-4 sm:grid-cols-2">
      <div class="grid content-start gap-1.5">
        <Label for="setup-hashtags">Hashtag tetap</Label>
        <Input id="setup-hashtags" bind:value={draft.hashtags} placeholder="#namamedia" autocomplete="off" />
        <span class={hint}>
          {#if draft.manualFooter && !draft.hashtags.trim()}Instruksi penutup di Profil caption ditulis manual dan tetap dipakai. Isi ini untuk menggantinya.
          {:else}Selalu ikut di setiap caption, maksimal {MAX_FIXED_HASHTAGS}.{tags.length ? ` Tersimpan sebagai ${tags.join(" ")}.` : ""}{/if}
        </span>
      </div>
      <div class="grid content-start gap-1.5">
        <Label for="setup-language">Bahasa caption</Label>
        <NativeSelect.Root id="setup-language" class="w-full" bind:value={draft.language}>
          {#each CAPTION_VOICE_LANGUAGES as language (language.id)}<NativeSelect.Option value={language.id}>{language.label}</NativeSelect.Option>{/each}
        </NativeSelect.Root>
      </div>
    </div>

    <div class="grid gap-1.5">
      <Label for="setup-closing">Kalimat penutup</Label>
      <Input id="setup-closing" bind:value={draft.closing} maxlength={CAPTION_VOICE_LIMITS.closing} placeholder="Konten ini dibuat untuk informasi dan hiburan." autocomplete="off" />
      <span class={hint}>Ditulis apa adanya di akhir setiap caption. Kosongkan bila tidak perlu.</span>
    </div>

    <div class="grid gap-1.5">
      <Label for="setup-example">Contoh caption <span class="text-muted-foreground font-normal">(opsional)</span></Label>
      <Textarea id="setup-example" bind:value={draft.example} rows={4} maxlength={CAPTION_VOICE_LIMITS.example} placeholder="Tempel satu caption terbaik Anda. AI meniru gaya dan panjangnya." />
      <span class={hint}>Masuk ke Contoh caption di Aturan caption. Tambah lagi nanti dengan “Tandai contoh bagus” di editor.</span>
    </div>
  </div>

  <div class="bg-muted/40 grid gap-1.5 rounded-lg border p-3 text-sm lg:sticky lg:top-4" data-testid="setup-caption-sample">
    <span class="text-muted-foreground flex items-center gap-1.5 text-xs"><Icon name="message" size={13} />Contoh gaya (bukan hasil AI)</span>
    <p>{sample.line}</p>
    <p class="text-muted-foreground">{sample.tags}</p>
    {#if draft.closing.trim()}<p class="text-muted-foreground">{draft.closing.trim()}</p>{/if}
    {#if draft.language !== "id"}<p class={hint}>Caption akan ditulis dalam bahasa {CAPTION_VOICE_LANGUAGES.find((language) => language.id === draft.language)?.label}.</p>{/if}
  </div>
</div>
