<script lang="ts">
  /**
   * The content's caption panel (the editor's Caption task, or beside "Belum ada output"):
   * Referensi → Mode (Berita · Informatif · Ikuti referensi) → "Buat 3 pilihan" (the worker writes
   * three options; the panel polls with "Mencari fakta…", "Menulis 3 pilihan…") → "Pilih caption"
   * cards with "Pakai yang ini" → the current version with "Ubah per bagian" → Sumber fakta. Gaya,
   * Identitas, Tipe and Asal konten sit folded under "Opsi lain". State: CaptionPanelState.
   * With the workspace's Caption pertama on "Tampilkan 3 pilihan", a new content's three options
   * open above everything ("Pilih caption pertama") until one is picked or the suggestion kept.
   */
  import WorkIdentityFields from "$lib/components/WorkIdentityFields.svelte";
  import { CONTENT_ORIGINS } from "@mokusocial/shared/src/source-post";
  import { CONTENT_TYPE_IDS, DEFAULT_CONTENT_TYPES } from "@mokusocial/caption-engine/src/content-types";
  import { DEFAULT_WORK_KINDS, kindHasDataBlock } from "@mokusocial/caption-engine/src/work-kinds";
  import type { WebSearchRoute } from "@mokusocial/caption-engine/src/web-search";
  import { CAPTION_MODE_IDS, CAPTION_MODES } from "@mokusocial/caption-engine/src/modes";
  import { describeReading } from "@mokusocial/caption-engine/src/reference";
  import CaptionStyleFields from "$lib/components/caption/CaptionStyleFields.svelte";
  import CaptionVariantCard from "$lib/components/caption/CaptionVariantCard.svelte";
  import CaptionPartsEditor from "$lib/components/caption/CaptionPartsEditor.svelte";
  import { captionPanelState } from "$lib/caption-panel.svelte";
  import { copyText } from "$lib/copy-text";
  import { firstCaptionReviewed, markFirstCaptionReviewed } from "$lib/first-caption.svelte";
  import { requestJson } from "$lib/caption-generation";
  import { requestSource } from "$lib/source-suggestion";
  import { captionFromStored } from "@mokusocial/caption-engine/src/parts";
  import { describeCaptionStyle, type CaptionStyle } from "@mokusocial/caption-engine/src/style";
  import type { CaptionGenerationView, StoredCaptionVariant } from "@mokusocial/caption-engine/src/generation";
  import { toast } from "svelte-sonner";
  import { tick } from "svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as NativeSelect from "$lib/components/ui/native-select/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Checkbox } from "$lib/components/ui/checkbox/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Progress } from "$lib/components/ui/progress/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import Icon from "$lib/components/Icon.svelte";

  let {
    content,
    captions,
    metadata = [],
    captionTrigger = "",
    initial = null,
    fullEditor = false,
    firstCaption = "auto",
    webSearch = "proxy",
    canConfigureAi = false,
    activeCaptionIndex = $bindable(0),
    onRefresh,
    onOpen,
  }: {
    content: { id: string; title?: string | null; context?: string | null; sourceText?: string | null };
    captions: any[];
    metadata?: any[];
    captionTrigger?: string;
    /** From the page load: the remembered style and the latest run. */
    initial?: { style: CaptionStyle | null; generation: CaptionGenerationView | null } | null;
    /** The design is open: a copyright line picked here also becomes its source line. */
    fullEditor?: boolean;
    /** The workspace's Caption pertama: "choose" shows the first caption's three options to pick from. */
    firstCaption?: "auto" | "choose";
    /** Where a caption's web search goes with the AI settings as they are now. */
    webSearch?: WebSearchRoute;
    /** App Admin: the note under empty facts links to Pengaturan. */
    canConfigureAi?: boolean;
    activeCaptionIndex?: number;
    onRefresh: () => Promise<void>;
    /** Opens the Caption task (from the "pilihan siap" toast). */
    onOpen?: () => void;
  } = $props();

  const panel = $derived(captionPanelState({
    contentId: content.id,
    context: content.context || content.sourceText || "",
    trigger: `${captionTrigger || "CAPTION"} ${content.title || ""}`.trim(),
    metadata,
    savedStyle: initial?.style ?? null,
    generation: initial?.generation ?? null,
  }));

  // While this panel shows, a finished run needs no toast; when it is closed, the toast offers "Lihat".
  $effect(() => {
    const state = panel;
    state.mounted += 1;
    state.openPanel = onOpen ?? null;
    return () => { state.mounted -= 1; };
  });

  // Options that arrive while the panel is open come into view (the form above them is long on phones).
  let lastStatus: string | undefined;
  $effect(() => {
    const status = panel.generation?.status;
    if (lastStatus && lastStatus !== "ready" && status === "ready") {
      void tick().then(() => document.getElementById("caption-options-heading")?.scrollIntoView({
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start",
      }));
    }
    lastStatus = status;
  });

  const identityTypeLabel: Record<string, string> = Object.fromEntries(Object.values(DEFAULT_WORK_KINDS).map((kind) => [kind.id, kind.label]));
  // AI and fan content show it on the folded card too (resmi does not need saying).
  const contentOriginLabel = $derived(panel.origin && panel.origin !== "resmi" ? CONTENT_ORIGINS.find((option) => option.id === panel.origin)?.label ?? "" : "");
  const contentTypeLabel = $derived(panel.contentType ? DEFAULT_CONTENT_TYPES[panel.contentType].label : "");
  const identityLine = $derived(panel.identity.title?.trim()
    ? [panel.identity.title.trim(), identityTypeLabel[panel.identity.entityType] || "", panel.identity.season || ""].filter(Boolean).join(" · ")
    : "");
  // Folded "Opsi lain" still says what is set in it.
  const optionsSummary = $derived([identityLine, contentTypeLabel, contentOriginLabel, panel.mode ? "" : "Gaya disesuaikan"].filter(Boolean).join(" · ") || "Gaya, identitas karya, tipe dan asal konten");
  // Under the reference: Identitas when it is filled (it wins), else what the text itself names.
  const readingLine = $derived(identityLine ? `Identitas karya: ${identityLine}` : describeReading(panel.reading));

  const currentCaption = $derived(captions[activeCaptionIndex] || null);
  const editing = $derived(!!panel.edit && panel.edit.captionId === currentCaption?.id);
  const progress = $derived(panel.progress);
  const generation = $derived(panel.generation);
  const options = $derived(generation?.status === "ready" ? generation.variants : []);
  // After a pick, the other options of that run stay one tap away (never in the version list).
  const otherOptions = $derived(generation?.status === "chosen"
    ? generation.variants.map((variant: StoredCaptionVariant, index: number) => ({ variant, index })).filter((item) => item.index !== generation.chosenIndex)
    : []);
  const captionMeta = $derived((currentCaption?.generationMetadata || null) as any);
  // A content's first caption: three options were written and one kept automatically (the worker's autoPick).
  const autoPick = $derived(captionMeta?.autoPick ? { reason: String(captionMeta.autoPick.reason || "").trim() } : null);
  const fromOption = $derived(captionMeta?.variant
    ? `Pilihan ${Number(captionMeta.variant.index) + 1}${autoPick && captionMeta.variant.of ? ` dari ${captionMeta.variant.of}` : ""}${captionMeta.variant.angle ? ` · ${captionMeta.variant.angle}` : ""}${autoPick ? " · dipilih otomatis" : ""}`
    : "");

  // Caption pertama = "Tampilkan 3 pilihan": while the newest caption is still the automatic pick,
  // its run's options are laid open at the top instead of folded under the caption.
  const firstChoice = $derived(firstCaption === "choose" && activeCaptionIndex === 0 && !!autoPick && !editing
    && generation?.status === "chosen" && generation.id === captionMeta?.generationId && generation.variants.length > 1
    && !firstCaptionReviewed(generation.id) ? generation : null);

  const originLabel: Record<string, { label: string; tone: string }> = {
    verified: { label: "Terverifikasi", tone: "ok" },
    grounded_source: { label: "Dari teks sumber", tone: "ok" },
    web_grounded: { label: "Pencarian web", tone: "ok" },
    research_unverified: { label: "Riset, belum pasti", tone: "warn" },
    editorial_fallback: { label: "Tidak terverifikasi", tone: "warn" },
  };
  function sourceName(source?: string, status?: string) {
    if (status === "verified") return source === "knowledge_base" ? "Basis data internal" : source === "jikan" ? "MyAnimeList" : source === "franchise_preset" ? "Hak cipta franchise" : "Input manual";
    return originLabel[status || ""]?.label || "Tidak terverifikasi";
  }
  const factRows = $derived(captionMeta?.metadataProvenance
    ? ([["title", "Judul karya"], ["studio", "Studio"], ["genreStatus", "Genre/Status"], ["release", "Release"], ["copyright", "Hak cipta"]] as const).map(([key, label]) => {
        const p = captionMeta.metadataProvenance[key] || {};
        const value = key === "copyright" ? String(p.value || "").split(" | ").join(", ") : p.value;
        // An unknown field is left out of the caption (no "Tidak terverifikasi" line).
        return { label, value, origin: !p.value ? "Tidak ditulis" : sourceName(p.source, p.status), tone: originLabel[p.status]?.tone || "warn", url: p.sourceUrl };
      })
    : []);
  // Every data line empty and no search result behind the caption: say why, and what fills them.
  // (A jenis karya without a data block has nothing to fill, so it gets no note.)
  const factsNote = $derived.by(() => {
    if (!factRows.length || factRows.some((row) => row.value) || captionMeta?.webSources?.length) return null;
    if (!kindHasDataBlock(captionMeta?.workKind?.id)) return null;
    if (webSearch === "none") return { reason: "Pencarian web belum berjalan: provider AI Anthropic butuh Tavily API key.", settings: true };
    if (webSearch === "off") return { reason: "Riset dengan pencarian web sedang dimatikan.", settings: true };
    return { reason: "Pencarian web tidak memberi sumber untuk caption ini.", settings: false };
  });

  /** "Pakai" on the suggested work: saved as Identitas karya; the data comes with the next caption. */
  async function useWorkGuess() {
    if (!(await panel.useWorkGuess())) {
      toast.error(panel.identityMessage || "Identitas gagal disimpan. Coba lagi.");
      return;
    }
    await onRefresh?.();
    toast.success("Identitas karya disimpan", { description: "Tekan \"Buat 3 pilihan baru\" agar data karyanya dicari." });
  }

  let copied = $state(false);
  async function copyCaption() {
    if (!currentCaption) return;
    if (await copyText(currentCaption.renderedContent)) {
      copied = true;
      setTimeout(() => (copied = false), 2500);
    } else {
      // The caption is on screen right below: say so instead of leaving the button silent.
      toast.error("Caption tidak bisa disalin otomatis", { description: "Browser menolak akses clipboard. Tekan lama teks caption di bawah, pilih semua, lalu salin." });
    }
  }

  async function afterChoose() {
    await onRefresh();
    activeCaptionIndex = 0;
  }

  /** A suggested copyright line joins the caption's Hak cipta (and the open design's source). */
  async function applyCopyrightSuggestion(line: string) {
    if (!currentCaption || currentCaption.renderedContent.includes(line)) return;
    const caption = captionFromStored(currentCaption.structuredContent, currentCaption.renderedContent);
    try {
      await requestJson(`/api/captions/${currentCaption.id}`, { method: "PATCH", body: { structuredContent: { copyright: [...caption.copyright, line] } } }, "Hak cipta gagal ditambahkan. Coba lagi.");
      // The open design takes the same line as its source credit (the editor shows a toast with Urungkan).
      if (fullEditor) requestSource(line);
      await onRefresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Hak cipta gagal ditambahkan. Coba lagi.");
    }
  }
</script>

<div class="editor-stack">
  {#if firstChoice}
    <section class="editor-card" aria-labelledby="caption-first-heading" data-testid="caption-first-choice">
      <div class="editor-card__head">
        <div>
          <h2 id="caption-first-heading">Pilih caption pertama</h2>
          <p class="text-muted-foreground mt-1 text-xs">AI menulis {firstChoice.variants.length} pilihan dan memakai Pilihan {(firstChoice.chosenIndex ?? 0) + 1} untuk sementara. Pakai yang lain, atau tetap dengan yang ini.</p>
        </div>
      </div>
      <ol class="grid gap-3" aria-label="Pilihan caption pertama">
        {#each firstChoice.variants as variant, index (index)}
          {@const current = index === firstChoice.chosenIndex}
          <li><CaptionVariantCard {variant} {index} {current} currentNote={autoPick?.reason ?? ""} choosing={panel.choosingIndex === index} disabled={panel.choosingIndex !== null}
            onChoose={(keep) => (current ? markFirstCaptionReviewed(firstChoice.id) : panel.choose(index, afterChoose, keep))} /></li>
        {/each}
      </ol>
    </section>
  {/if}

  <section class="editor-card" aria-labelledby="caption-engine-heading">
    <div class="editor-card__head">
      <div>
        <h2 id="caption-engine-heading">Buat caption dengan AI</h2>
        <p class="text-muted-foreground mt-1 text-xs">Tulis referensi, pilih mode, lalu AI menulis 3 pilihan untuk dipilih.</p>
      </div>
    </div>

    <div class="grid gap-2">
      <Label for="caption-context">Referensi</Label>
      <Textarea id="caption-context" rows={4} bind:value={panel.context} placeholder={"Tulis atau tempel bahan caption.\nNama karya dan tipe boleh ditulis di sini, misalnya:\nAnime: Frieren\nTipe: berita"} />
      <p class="text-muted-foreground text-xs" data-testid="caption-reading">{readingLine || "Nama karya dan tipe konten boleh ditulis di sini, misalnya “Anime: Frieren” atau “Tipe: berita”."}</p>
    </div>

    <div class="grid gap-2">
      <span id="caption-mode-label" class="text-sm font-medium">Mode</span>
      <div class="seg caption-modes" role="group" aria-labelledby="caption-mode-label" data-testid="caption-mode">
        {#each CAPTION_MODE_IDS as id (id)}
          <button type="button" aria-pressed={panel.mode === id} disabled={panel.generating} onclick={() => panel.pickMode(id)}>{CAPTION_MODES[id].label}</button>
        {/each}
      </div>
      <p class="text-muted-foreground text-xs" data-testid="caption-mode-hint">{panel.mode ? CAPTION_MODES[panel.mode].hint : `Gaya disesuaikan di Opsi lain (${describeCaptionStyle(panel.style)}). Pilih mode untuk kembali ke bawaannya.`}</p>
    </div>

    <!-- What the post says about its origin (an uploader's "Yep" to "Is this ai?") is offered here, not hidden in Opsi lain. -->
    {#if panel.originSuggestion && panel.originSuggestion.origin !== panel.origin}
      <p class="text-xs" data-testid="caption-origin-suggestion"><span class="text-muted-foreground">Saran asal konten dari post: <strong class="text-foreground">{CONTENT_ORIGINS.find((option) => option.id === panel.originSuggestion?.origin)?.label}</strong>. {panel.originSuggestion.reason}</span>
        <Button variant="link" size="sm" class="h-auto p-0 ps-1 text-xs" onclick={() => { if (panel.originSuggestion) panel.origin = panel.originSuggestion.origin; }}>Pakai</Button></p>
    {/if}

    <details class="details-card identity-card group" bind:open={panel.optionsOpen} data-testid="caption-options">
      <summary>
        <Icon name="chevron-right" size={15} class="shrink-0 transition-transform group-open:rotate-90" />
        <span class="identity-card__label">Opsi lain</span>
        <span class="identity-card__summary">{optionsSummary}</span>
      </summary>
      <div class="grid gap-5 px-3 pb-3">
        <div class="grid gap-3">
          <CaptionStyleFields bind:style={panel.style} hint="Isi mode yang dipilih. Mengubahnya membuat mode menjadi “disesuaikan”; fakta tetap dari sumber." />
          <div class="flex items-center gap-2"><Checkbox id="caption-editorial-primary" bind:checked={panel.editorialPrimary} /><Label for="caption-editorial-primary" class="font-normal">Utamakan referensi sebagai arah caption</Label></div>
        </div>

        <div class="grid gap-4 border-t pt-4">
          <WorkIdentityFields bind:value={panel.identity} disabled={panel.identitySaving || panel.generating} />
          <!-- Tipe konten: the headline pattern, caption rules and the design's tagline (presets on Profil caption). -->
          <div class="grid gap-1.5">
            <Label for="caption-type">Tipe konten</Label>
            <NativeSelect.Root id="caption-type" bind:value={panel.contentType} disabled={panel.identitySaving || panel.generating} data-testid="caption-type">
              <NativeSelect.Option value="">Pilih tipe konten…</NativeSelect.Option>
              {#each CONTENT_TYPE_IDS as id (id)}<NativeSelect.Option value={id}>{DEFAULT_CONTENT_TYPES[id].label}</NativeSelect.Option>{/each}
            </NativeSelect.Root>
            {#if panel.contentType}<p class="text-muted-foreground text-xs">{DEFAULT_CONTENT_TYPES[panel.contentType].hint}</p>{/if}
          </div>
          <!-- Asal konten: AI and fan content must say so in the headline and caption; "Tidak jelas" warns before posting. -->
          <div class="grid gap-1.5">
            <Label for="caption-origin">Asal konten</Label>
            <NativeSelect.Root id="caption-origin" bind:value={panel.origin} disabled={panel.identitySaving || panel.generating} data-testid="caption-origin">
              <NativeSelect.Option value="">Pilih asal konten…</NativeSelect.Option>
              {#each CONTENT_ORIGINS as option (option.id)}<NativeSelect.Option value={option.id}>{option.label}</NativeSelect.Option>{/each}
            </NativeSelect.Root>
            {#if panel.origin}
              <p class="text-muted-foreground text-xs">{CONTENT_ORIGINS.find((option) => option.id === panel.origin)?.hint}{panel.originConfirmed ? "" : " Simpan identitas untuk memastikan."}</p>
            {/if}
          </div>
          <div class="flex flex-wrap items-center gap-4">
            <Button variant="outline" size="sm" onclick={async () => { if (await panel.saveIdentity()) await onRefresh?.(); }} disabled={panel.identitySaving || panel.generating}>{panel.identitySaving ? "Menyimpan…" : "Simpan identitas"}</Button>
            {#if panel.identityMessage}<p class={panel.identityError ? "text-destructive text-xs" : "text-muted-foreground text-xs"} role="status">{panel.identityMessage}</p>{/if}
          </div>
        </div>

        <div class="grid gap-2 border-t pt-4">
          <Label for="caption-trigger">Kata pemicu caption</Label>
          <Input id="caption-trigger" bind:value={panel.trigger} />
          <span class="text-muted-foreground text-xs">Penanda yang dipakai sistem untuk memulai caption. Huruf besar dan kecil dianggap sama.</span>
        </div>
      </div>
    </details>

    {#if panel.errorMessage && !panel.generating}
      <Alert.Root variant="destructive" data-testid="caption-error">
        <Icon name="x-circle" />
        <Alert.Title>Caption belum berhasil dibuat</Alert.Title>
        <Alert.Description>{panel.errorMessage}</Alert.Description>
      </Alert.Root>
    {/if}

    {#if progress}
      <!-- The run's state for people and scripts: data-stage is the stage id ("queued", "retry", "facts", …). -->
      <div class="bg-muted/40 grid gap-2 rounded-lg border px-3 py-2.5" role="status" aria-live="polite" data-testid="caption-status" data-stage={panel.generation?.stage ?? (panel.starting ? "starting" : "")}>
        <div class="flex items-start justify-between gap-2">
          <span class="inline-flex items-center gap-2 text-sm font-medium"><Icon name="loader" size={15} class="animate-spin" />{progress.label}</span>
          {#if panel.generation && !panel.starting}
            <Button variant="outline" size="sm" data-testid="caption-cancel" onclick={() => panel.cancel()} disabled={panel.cancelling}>{panel.cancelling ? "Membatalkan…" : "Batal"}</Button>
          {/if}
        </div>
        <Progress value={progress.progress} aria-label="Kemajuan pembuatan caption" />
        {#if panel.progressDetails.length}<span class="text-xs font-medium tabular-nums">{panel.progressDetails.join(" · ")}</span>{/if}
        <span class="text-muted-foreground text-xs">Panel dan tab ini boleh ditutup; pembuatan berjalan di server dan pilihannya muncul di sini saat dibuka lagi.</span>
      </div>
    {/if}

    <div class="editor-card__foot">
      <Button class="max-sm:w-full" data-testid="caption-generate" onclick={() => panel.generate()} disabled={panel.generating}>
        {#if panel.generating}<Icon name="loader" class="animate-spin" /><span>Sedang membuat…</span>{:else}<Icon name="sparkles" /><span>{captions.length || options.length ? "Buat 3 pilihan baru" : "Buat 3 pilihan"}</span>{/if}
      </Button>
    </div>
  </section>

  {#if options.length}
    <section class="editor-card" aria-labelledby="caption-options-heading">
      <div class="editor-card__head">
        <div>
          <h2 id="caption-options-heading">Pilih caption</h2>
          <p class="text-muted-foreground mt-1 text-xs">{options.length > 1 ? `${options.length} pilihan dengan fakta dan aturan hashtag yang sama.` : "Satu pilihan."} Yang tidak dipakai tidak masuk ke versi caption.</p>
        </div>
      </div>
      {#if generation?.usedAI === false}
        <Alert.Root>
          <Icon name="info" />
          <Alert.Title>AI tidak menjawab</Alert.Title>
          <Alert.Description>Ini caption cadangan dari template. Buat lagi sebentar lagi untuk pilihan dari AI.</Alert.Description>
        </Alert.Root>
      {/if}
      <ol class="grid gap-3" aria-label="Pilihan caption">
        {#each options as variant, index (index)}
          <li><CaptionVariantCard {variant} {index} choosing={panel.choosingIndex === index} disabled={panel.choosingIndex !== null || panel.discarding} onChoose={(keep) => panel.choose(index, afterChoose, keep)} /></li>
        {/each}
      </ol>
      <div class="flex justify-end">
        <Button variant="ghost" size="sm" disabled={panel.discarding || panel.choosingIndex !== null} onclick={() => panel.discard()}>Buang pilihan</Button>
      </div>
    </section>
  {/if}

  {#if captions.length > 0 && currentCaption}
    <section class="editor-card" aria-labelledby="caption-version-heading">
      <div class="editor-card__head">
        <div class="min-w-0">
          <h2 id="caption-version-heading">Caption versi {captions.length - activeCaptionIndex}</h2>
          <p class="text-muted-foreground mt-1 text-xs">{new Date(currentCaption.createdAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}{fromOption ? ` · ${fromOption}` : ""}</p>
          {#if autoPick?.reason}<p class="text-muted-foreground mt-0.5 text-xs">Alasan: {autoPick.reason}</p>{/if}
        </div>
        <div class="flex flex-wrap items-center gap-2">
          {#if captions.length > 1}
            <Label class="sr-only" for="caption-version">Pilih versi caption</Label>
            <NativeSelect.Root id="caption-version" size="sm" class="min-w-28" bind:value={activeCaptionIndex} disabled={editing}>
              {#each captions as caption, index (caption.id)}<NativeSelect.Option value={index}>Versi {captions.length - index}</NativeSelect.Option>{/each}
            </NativeSelect.Root>
          {/if}
          {#if !editing}
            <Button variant="outline" size="sm" onclick={() => panel.startEdit(currentCaption)}><Icon name="edit" />Ubah per bagian</Button>
            <Button variant="outline" size="sm" onclick={copyCaption}><Icon name="copy" />{copied ? "Tersalin" : "Salin"}</Button>
            <Button variant="ghost" size="sm" title="Caption ini jadi contoh nada untuk caption berikutnya (Profil caption → Contoh yang disetujui)" onclick={() => panel.markExample(currentCaption.id)} disabled={panel.markingExample} data-testid="caption-mark-example"><Icon name="check-circle" />{panel.markingExample ? "Menandai…" : "Tandai contoh bagus"}</Button>
          {/if}
        </div>
      </div>
      {#if editing}
        <CaptionPartsEditor {panel} onSave={() => panel.saveEdit(onRefresh)} />
      {:else}
        <p class="caption-text caption-text--full">{currentCaption.renderedContent}</p>
      {/if}
      {#if otherOptions.length && !editing && !firstChoice}
        <details class="details-card group">
          <summary><Icon name="chevron-right" size={15} class="transition-transform group-open:rotate-90" />Pilihan lain dari pembuatan terakhir ({otherOptions.length})</summary>
          <ol class="grid gap-3 px-3 pb-3">
            {#each otherOptions as option (option.index)}
              <li><CaptionVariantCard variant={option.variant} index={option.index} choosing={panel.choosingIndex === option.index} disabled={panel.choosingIndex !== null} onChoose={(keep) => panel.choose(option.index, afterChoose, keep)} /></li>
            {/each}
          </ol>
        </details>
      {/if}
    </section>

    {#if captionMeta}
      <section class="editor-card" aria-labelledby="caption-facts-heading">
        <div class="editor-card__head">
          <div>
            <h2 id="caption-facts-heading">Sumber fakta</h2>
            <p class="text-muted-foreground mt-1 text-xs">{captionMeta.model ? `Dibuat dengan ${captionMeta.model}` : "Asal setiap data teknis di caption ini"}{captionMeta.webSources?.length ? ` · ${captionMeta.webSources.length} sumber dari pencarian web` : ""}</p>
          </div>
        </div>
        <dl class="fact-list">
          {#each factRows as row (row.label)}
            <div class="fact-row">
              <dt>{row.label}</dt>
              <dd>
                <span class="fact-value">{row.value || "Tidak ada"}</span>
                <span class="fact-origin" data-tone={row.tone}>
                  {#if row.url}<a href={row.url} target="_blank" rel="noreferrer">{row.origin}<Icon name="external-link" size={11} /></a>{:else}{row.origin}{/if}
                </span>
              </dd>
            </div>
          {/each}
        </dl>
        {#if factsNote}
          <div class="text-muted-foreground grid gap-2 rounded-lg border px-3 py-2 text-xs leading-relaxed" role="note" data-testid="facts-note">
            <p>
              Caption ini ditulis tanpa sumber, jadi data karyanya kosong. {factsNote.reason}
              {#if factsNote.settings}{#if canConfigureAi}<a class="text-foreground underline underline-offset-4" href="/settings#ai-web-search">Atur di Pengaturan</a>.{:else}App Admin mengaturnya di Pengaturan.{/if}{/if}
              {#if identityLine}Identitas karya: {identityLine}. Datanya dicari saat caption dibuat lagi ("Buat 3 pilihan baru"); bila tetap kosong, judul itu tidak ditemukan di MyAnimeList.{:else}Cara lain: isi Identitas karya di Opsi lain (judul dan jenisnya), lalu buat caption lagi.{/if}
            </p>
            <!-- The AI's reading of which work this is: a suggestion to take, never filled in by itself. -->
            {#if !identityLine}
              {#if panel.workGuess}
                {@const guess = panel.workGuess}
                <div class="flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="work-guess">
                  <p class="min-w-0 flex-1 basis-56">
                    Saran identitas karya: <strong class="text-foreground">{guess.confirmed?.title || guess.title}</strong> · {identityTypeLabel[guess.entityType] || guess.entityType}.
                    {#if guess.confirmed}
                      {guess.confirmed.source}{[guess.confirmed.studio, guess.confirmed.release].some(Boolean) ? `: ${[guess.confirmed.studio, guess.confirmed.release].filter(Boolean).join(", ")}` : " mengenal judul ini"}.
                      {#if guess.confirmed.url}<a class="text-foreground underline underline-offset-4" href={guess.confirmed.url} target="_blank" rel="noreferrer">Lihat</a>{/if}
                    {:else}
                      Belum dikonfirmasi MyAnimeList, cek judulnya dulu.
                    {/if}
                  </p>
                  <Button variant="outline" size="sm" data-testid="work-guess-use" disabled={panel.identitySaving || panel.generating} onclick={useWorkGuess}>{panel.identitySaving ? "Menyimpan…" : "Pakai"}</Button>
                </div>
              {:else}
                <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <Button variant="outline" size="sm" data-testid="work-guess-find" disabled={panel.workGuessBusy} onclick={() => panel.guessWork()}>
                    {#if panel.workGuessBusy}<Icon name="loader" class="animate-spin" /><span>Mencari…</span>{:else}<Icon name="search" /><span>Cari karyanya</span>{/if}
                  </Button>
                  <p class="min-w-0 flex-1 basis-56" role="status">{panel.workGuessMessage || "AI membaca post dan caption ini, lalu menyarankan Identitas karyanya."}</p>
                </div>
              {/if}
            {/if}
          </div>
        {/if}
        {#if captionMeta.copyrightSuggestions?.length}
          <div class="grid gap-2">
            <span class="text-sm font-medium">Saran hak cipta (belum ada sumber, cek dulu sebelum dipakai)</span>
            {#each captionMeta.copyrightSuggestions as suggestion (suggestion)}
              <Button variant="outline" class="h-auto min-h-9 w-full justify-between py-2 text-left whitespace-normal" disabled={currentCaption.renderedContent.includes(suggestion) || editing} onclick={() => applyCopyrightSuggestion(suggestion)}>
                <span>{suggestion}</span><strong class="shrink-0">{currentCaption.renderedContent.includes(suggestion) ? "Terpakai" : "Pakai"}</strong>
              </Button>
            {/each}
          </div>
        {/if}
        {#if captionMeta.webSources?.length}
          <details class="details-card group">
            <summary><Icon name="chevron-right" size={15} class="transition-transform group-open:rotate-90" />Hasil pencarian yang dipakai</summary>
            <div class="grid gap-2 px-3 pb-3">
              <ul class="web-sources">
                {#each captionMeta.webSources as source (source.uri)}
                  <li><a href={source.uri} target="_blank" rel="noreferrer">{source.title}<Icon name="external-link" size={11} /></a></li>
                {/each}
              </ul>
              {#if captionMeta.webQueries?.length}<p class="text-muted-foreground text-xs">Kata kunci: {captionMeta.webQueries.join(" · ")}</p>{/if}
            </div>
          </details>
        {/if}
      </section>
    {/if}
  {/if}
</div>

<style>
  /* Cards of the panel; in the editor's Caption task StudioShell lays them flat (no card in a card). */
  /* A narrow panel (the editor at tablet width): "Ikuti referensi" takes two lines instead of being cut. */
  .caption-modes button { padding-inline: .4rem; line-height: 1.15; text-align: center; white-space: normal; }
  .caption-text { color: var(--foreground); font-size: .875rem; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
  .caption-text--full { padding: 1rem; border: 1px solid var(--border); border-radius: var(--radius); background: var(--muted); }
  .editor-stack { display: grid; min-width: 0; gap: 1rem; }
  .editor-card { display: grid; min-width: 0; gap: 1rem; padding: 1.25rem; border: 1px solid var(--border); border-radius: calc(var(--radius) * 1.4); background: var(--card); }
  .editor-card__head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: .75rem; }
  .editor-card__head h2 { color: var(--foreground); font-size: 1rem; font-weight: 700; letter-spacing: -.01em; }
  .editor-card__foot { display: flex; justify-content: flex-end; }
  @media (max-width: 640px) { .editor-card { padding: 1rem; } }

  .fact-list { display: grid; gap: .35rem; }
  .fact-row { display: grid; grid-template-columns: 7.5rem minmax(0, 1fr); gap: .75rem; align-items: baseline; padding: .55rem .75rem; border-radius: calc(var(--radius) * .8); background: var(--muted); }
  .fact-row dt { color: color-mix(in oklab, var(--muted-foreground) 80%, var(--foreground)); font-size: .75rem; font-weight: 650; }
  .fact-row dd { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .25rem .75rem; min-width: 0; }
  .fact-value { min-width: 0; color: var(--foreground); font-size: .875rem; font-weight: 650; overflow-wrap: anywhere; }
  .fact-origin { flex-shrink: 0; font-size: .75rem; font-weight: 650; }
  .fact-origin[data-tone="ok"] { color: light-dark(#047857, #34d399); }
  .fact-origin[data-tone="warn"] { color: light-dark(#8A5A12, #F2C46D); }
  .fact-origin a { display: inline-flex; align-items: center; gap: .2rem; color: inherit; text-decoration: underline; text-underline-offset: 2px; }
  .web-sources { display: grid; gap: .3rem; }
  .web-sources a { display: inline-flex; align-items: center; gap: .3rem; color: var(--foreground); font-size: .8125rem; text-decoration: underline; text-underline-offset: 2px; }
  @media (max-width: 480px) { .fact-row { grid-template-columns: minmax(0, 1fr); gap: .15rem; } }

  .details-card { border: 1px solid var(--border); border-radius: var(--radius); }
  .details-card > summary { display: flex; min-height: 2.75rem; align-items: center; gap: .4rem; padding-inline: .75rem; cursor: pointer; font-size: .875rem; font-weight: 600; list-style: none; }
  .details-card > summary::-webkit-details-marker { display: none; }
  /* Opsi lain: the summary line names what is set in it, so the folded card still says so. */
  .identity-card > summary { flex-wrap: wrap; row-gap: 0; padding-block: .5rem; }
  .identity-card__summary { flex-basis: 100%; min-width: 0; padding-left: 1.4rem; overflow: hidden; color: var(--muted-foreground); font-size: .75rem; font-weight: 400; text-overflow: ellipsis; white-space: nowrap; }
  .identity-card[open] .identity-card__summary { display: none; }
</style>
