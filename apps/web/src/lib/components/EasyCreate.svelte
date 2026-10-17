<script lang="ts">
  /**
   * Easy creation ("Mode mudah"): paste a link or pick files, choose one of the workspace's
   * enabled templates for that format, start. The content page then shows the worker's progress
   * and opens the easy review. Uses the same POST /api/content as the full form.
   */
  import { goto } from "$app/navigation";
  import { onMount, tick } from "svelte";
  import Icon from "./Icon.svelte";
  import TemplatePreview from "./TemplatePreview.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Spinner } from "$lib/components/ui/spinner/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { cn } from "$lib/utils.js";
  import type { WorkspaceTemplateChoice } from "$lib/output-formats";
  import { EASY_FORMAT_LABEL, easySourceFormat, easyTemplateChoices, isImageFile, pickEasyTemplate } from "$lib/easy-create";

  let {
    workspaceTemplates = [],
    templates = [],
    templateUses = {},
  }: {
    workspaceTemplates?: WorkspaceTemplateChoice[];
    /** Enabled templates with their workspace default, for the thumbnails. */
    templates?: Array<{ id: string; name: string; type: string; defaultConfig?: Record<string, any> | null }>;
    /** Outputs per template in this workspace; the most used one is pre-selected. */
    templateUses?: Record<string, number>;
  } = $props();

  let link = $state("");
  let files = $state<File[]>([]);
  let previews = $state<string[]>([]);
  let context = $state("");
  let fileInput = $state<HTMLInputElement | null>(null);
  let dragging = $state(false);
  let isSubmitting = $state(false);
  let errorMessage = $state("");

  const source = $derived(easySourceFormat(link, files));
  const format = $derived(source.format);
  const choices = $derived(easyTemplateChoices(format, workspaceTemplates)
    .map((choice) => ({ ...choice, template: templates.find((template) => template.id === choice.id) }))
    .filter((choice) => Boolean(choice.template)));
  const suggested = $derived(pickEasyTemplate(choices, format, templateUses));
  let templateId = $state("");
  let pickedFor = "";
  // A new format pre-selects again; a choice the user made for this format stays.
  $effect.pre(() => {
    if (`${format}` !== pickedFor || !choices.some((choice) => choice.id === templateId)) { pickedFor = `${format}`; templateId = suggested || ""; }
  });
  const isUpload = $derived(files.length > 0);
  const needsContext = $derived(isUpload);
  const ready = $derived(Boolean(format && templateId && !source.error && (!needsContext || context.trim())));

  function setFiles(list: FileList | File[] | null | undefined) {
    previews.forEach((url) => URL.revokeObjectURL(url));
    files = Array.from(list || []);
    previews = files.map((file) => (isImageFile(file) ? URL.createObjectURL(file) : ""));
    if (files.length) link = "";
    errorMessage = "";
  }
  function removeFile(index: number) {
    setFiles(files.filter((_, i) => i !== index));
  }
  function onDrop(event: DragEvent) {
    event.preventDefault();
    dragging = false;
    if (event.dataTransfer?.files?.length) setFiles(event.dataTransfer.files);
  }
  onMount(() => () => previews.forEach((url) => URL.revokeObjectURL(url)));

  // Radio group of template cards: arrows move and select, like native radios.
  async function onCardKeydown(event: KeyboardEvent, index: number) {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    if (!(event.key in keys)) return;
    event.preventDefault();
    const next = choices[(index + keys[event.key] + choices.length) % choices.length];
    templateId = next.id;
    await tick();
    document.getElementById(`easy-template-${next.id}`)?.focus();
  }

  /** API messages are Indonesian already, except a few technical English ones: those get plain text. */
  function friendlyError(message: string | undefined, status: number): string {
    if (status === 401) return "Sesi Anda berakhir. Muat ulang halaman lalu masuk lagi.";
    if (status === 413) return "File terlalu besar untuk diunggah. Pilih file yang lebih kecil, atau tempel link-nya saja.";
    if (status >= 500) return "Server sedang bermasalah. Coba lagi sebentar lagi.";
    if (message && !/\b(is required|not found|invalid|unsupported)\b/i.test(message)) return message;
    return "Konten belum bisa dibuat. Periksa sumbernya lalu coba lagi.";
  }

  async function start(event?: SubmitEvent) {
    event?.preventDefault();
    errorMessage = "";
    if (source.error) { errorMessage = source.error; return; }
    if (!format) { errorMessage = "Tempel link atau pilih file dulu."; return; }
    if (!templateId) { errorMessage = "Belum ada template aktif untuk format ini. Minta admin workspace mengaktifkannya."; return; }
    if (needsContext && !context.trim()) { errorMessage = "Tulis satu kalimat tentang isi file, supaya AI bisa menulis caption."; return; }
    isSubmitting = true;
    try {
      const outputs = JSON.stringify([{ format, templateId }]);
      let response: Response;
      if (isUpload) {
        const form = new FormData();
        files.forEach((file) => form.append("sourceFiles", file));
        form.set("context", context.trim());
        form.set("outputs", outputs);
        response = await fetch("/api/content", { method: "POST", body: form });
      } else {
        response = await fetch("/api/content", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sourceType: "url", sourceUrl: link.trim(), context: context.trim() || undefined, outputs: JSON.parse(outputs) }),
        });
      }
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(friendlyError(body.message || body.error, response.status));
      const query = new URLSearchParams();
      if (!body.created) query.set("existing", "1");
      if (body.outputs?.[0]?.id) query.set("output", body.outputs[0].id);
      await goto(`/content/${body.content.id}${query.size ? `?${query}` : ""}`);
    } catch (error) {
      errorMessage = error instanceof TypeError ? "Koneksi terputus. Periksa internet lalu coba lagi." : error instanceof Error ? error.message : "Konten belum bisa dibuat. Coba lagi.";
      isSubmitting = false;
    }
  }
</script>

{#snippet stepTitle(id: string, num: number, label: string, waiting = false)}
  <h2 class="flex items-center gap-2.5 text-base font-semibold" {id}>
    <span class={cn("inline-grid size-7 shrink-0 place-items-center rounded-full text-[0.8125rem] font-bold", waiting ? "bg-muted text-foreground/70 border" : "bg-foreground text-background")} aria-hidden="true">{num}</span>{label}
    {#if num === 2 && format}<span class="text-muted-foreground ml-auto text-[0.8125rem] font-semibold">{EASY_FORMAT_LABEL[format]}</span>{/if}
  </h2>
{/snippet}

<form class="grid min-w-0 gap-4" aria-label="Buat konten, mode mudah" onsubmit={start}>
  <Card.Root role="region" aria-labelledby="easy-step-source" class="gap-4">
    <Card.Header>{@render stepTitle("easy-step-source", 1, "Sumber")}</Card.Header>
    <Card.Content class="grid gap-2">
      <Label for="easy-link">Tempel link video</Label>
      <Input id="easy-link" class="h-11 text-base" type="url" inputmode="url" autocomplete="off" placeholder="https://www.tiktok.com/@akun/video/…" bind:value={link} disabled={isSubmitting || isUpload} aria-describedby="easy-link-hint" />
      <p class="text-muted-foreground text-xs" id="easy-link-hint">YouTube, TikTok, X, atau Facebook. Satu video publik per link.</p>

      <div class="text-muted-foreground before:bg-border after:bg-border my-2 flex items-center gap-3 text-xs font-semibold tracking-wide uppercase before:h-px before:flex-1 after:h-px after:flex-1" aria-hidden="true"><span>atau</span></div>

      <div class={cn("bg-muted/50 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-dashed p-4", dragging && "border-foreground")}
        ondragover={(event) => { event.preventDefault(); dragging = true; }} ondragleave={() => (dragging = false)} ondrop={onDrop} role="group" aria-label="Unggah file">
        <Button variant="outline" class="min-h-11" onclick={() => fileInput?.click()} disabled={isSubmitting}>
          <Icon name="upload" size={18} />{files.length ? "Ganti file" : "Unggah video atau gambar"}
        </Button>
        <span class="text-foreground/70 text-xs">Satu video (maks. 95 MB), atau 1–10 gambar (maks. 20 MB per gambar).</span>
        <input bind:this={fileInput} type="file" multiple accept="video/*,image/*" class="sr-only" tabindex="-1" aria-hidden="true" onchange={(event) => setFiles(event.currentTarget.files)} />
      </div>

      {#if files.length}
        <ul class="mt-1 grid gap-2" aria-label="File terpilih">
          {#each files as file, index (file.name + index)}
            <li class="flex min-w-0 items-center gap-3 rounded-lg border py-1.5 pr-1.5 pl-2">
              {#if previews[index]}<img src={previews[index]} alt="" class="size-10 shrink-0 rounded-md object-cover" />{:else}<span class="bg-muted grid size-10 shrink-0 place-items-center rounded-md"><Icon name="film" size={18} /></span>{/if}
              <span class="min-w-0 flex-1 truncate text-[0.8125rem]">{file.name}</span>
              <Button variant="ghost" size="icon" class="text-muted-foreground" aria-label={`Hapus ${file.name}`} onclick={() => removeFile(index)} disabled={isSubmitting}><Icon name="close" size={16} /></Button>
            </li>
          {/each}
        </ul>
        <Label class="mt-3" for="easy-context">Tentang apa ini?</Label>
        <Textarea id="easy-context" rows={2} maxlength={1000} bind:value={context} disabled={isSubmitting} placeholder="Contoh: Trailer kedua anime Frieren musim 2, tayang Januari." aria-describedby="easy-context-hint" />
        <p class="text-muted-foreground text-xs" id="easy-context-hint">Satu kalimat cukup. AI menulis caption dari sini.</p>
      {:else}
        <details class="group mt-1">
          <summary class="text-muted-foreground hover:text-foreground flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[0.8125rem] font-semibold [&::-webkit-details-marker]:hidden">
            <Icon name="chevron-right" size={14} class="transition-transform group-open:rotate-90" />Tambah catatan untuk caption (opsional)
          </summary>
          <Textarea class="mt-2" rows={2} maxlength={1000} bind:value={context} disabled={isSubmitting} aria-label="Catatan untuk caption" placeholder="Sudut pandang atau info yang harus ada di caption." />
        </details>
      {/if}
      {#if source.error}<p class="text-destructive mt-1 text-[0.8125rem]" role="alert">{source.error}</p>{/if}
    </Card.Content>
  </Card.Root>

  <Card.Root role="region" aria-labelledby="easy-step-format" class="gap-4">
    <Card.Header>{@render stepTitle("easy-step-format", 2, "Format", !format)}</Card.Header>
    <Card.Content>
      {#if !format}
        <p class="text-muted-foreground text-sm">Tempel link atau pilih file dulu. Pilihan template muncul di sini.</p>
      {:else if !choices.length}
        <p class="text-muted-foreground text-sm" role="note">Belum ada template {EASY_FORMAT_LABEL[format].toLowerCase()} yang aktif di workspace ini. Minta admin workspace mengaktifkannya di halaman Template.</p>
      {:else}
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(9rem,1fr))]" role="radiogroup" aria-labelledby="easy-step-format" data-format={format}>
          {#each choices as choice, index (choice.id)}
            <!-- Selected in ink, never terracotta (DESIGN.md: The One Voice Rule). -->
            <button type="button" role="radio" id={`easy-template-${choice.id}`} aria-checked={templateId === choice.id} tabindex={templateId === choice.id ? 0 : -1}
              class="bg-card hover:border-foreground/30 aria-checked:border-foreground aria-checked:ring-foreground relative grid min-w-0 cursor-pointer content-start gap-2 rounded-lg border p-2 text-left aria-checked:ring-1 disabled:cursor-not-allowed disabled:opacity-70"
              data-template-id={choice.id} disabled={isSubmitting} onclick={() => (templateId = choice.id)} onkeydown={(event) => onCardKeydown(event, index)}>
              <span class="bg-muted pointer-events-none block overflow-hidden rounded-md" aria-hidden="true">
                {#if choice.template}<TemplatePreview template={choice.template} baseWidth={format === "video" ? 200 : 240} />{/if}
              </span>
              <span class="flex min-h-6 items-center gap-1.5 text-[0.8125rem] leading-tight font-semibold">
                {#if templateId === choice.id}<Icon name="check-circle" size={16} />{/if}
                <span>{choice.name}</span>
              </span>
              {#if choice.id === suggested}<span class="bg-foreground text-background absolute top-3.5 left-3.5 rounded-full px-2 py-0.5 text-[0.6875rem] font-bold">{(templateUses[choice.id] || 0) > 0 ? "Paling sering dipakai" : "Bawaan"}</span>{/if}
            </button>
          {/each}
        </div>
      {/if}
    </Card.Content>
  </Card.Root>

  {#if errorMessage}<Alert.Root variant="destructive"><Icon name="alert-triangle" /><Alert.Description>{errorMessage}</Alert.Description></Alert.Root>{/if}

  <!-- Phones: above the bottom nav; the button takes the full width in thumb reach. -->
  <div class="bg-background/95 sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-3 px-1 py-3 backdrop-blur-md max-sm:bottom-[calc(4.1rem+env(safe-area-inset-bottom))]">
    <p class="text-muted-foreground text-xs max-sm:order-2">Sumber diambil, lalu AI menulis caption dan desain disiapkan. Biasanya 1–2 menit.</p>
    <Button type="submit" size="lg" class="min-h-12 min-w-40 max-sm:w-full" disabled={isSubmitting || !ready} aria-busy={isSubmitting}>
      {#if isSubmitting}<Spinner aria-hidden="true" />{isUpload ? "Mengunggah…" : "Menyimpan…"}{:else}<Icon name="sparkles" size={18} />Mulai{/if}
    </Button>
  </div>
</form>
