<script lang="ts">
  import { goto } from "$app/navigation";
  import { onMount, untrack } from "svelte";
  import { page } from "$app/stores";
  import { EASY_IMAGE_TEMPLATES, IMAGE_DESIGNS, resolveTemplateConfig } from "@mokusocial/template-engine";
  import Icon from "$lib/components/Icon.svelte";
  import PageHeader from "$lib/components/PageHeader.svelte";
  import EditorialPreview from "$lib/components/EditorialPreview.svelte";
  import ScaledPreview from "$lib/components/ScaledPreview.svelte";
  import WorkIdentityFields from "$lib/components/WorkIdentityFields.svelte";
  import EasyCreate from "$lib/components/EasyCreate.svelte";
  import OutputFormatPicker from "$lib/components/OutputFormatPicker.svelte";
  import * as Alert from "$lib/components/ui/alert/index.js";
  import * as Card from "$lib/components/ui/card/index.js";
  import { Button } from "$lib/components/ui/button/index.js";
  import { Input } from "$lib/components/ui/input/index.js";
  import { Label } from "$lib/components/ui/label/index.js";
  import { Spinner } from "$lib/components/ui/spinner/index.js";
  import { Textarea } from "$lib/components/ui/textarea/index.js";
  import { cn } from "$lib/utils.js";
  import { defaultOutputPlan, orderOutputRequests, sameOutputRequests, type OutputRequest, type OutputSourceKind, type WorkspaceTemplateChoice } from "$lib/output-formats";
  import type { WorkIdentity } from "@mokusocial/shared";

  /** Easy mode ("Mode mudah", the default for creators) first; the other modes are the full options. */
  let { data = {} }: {
    data?: {
      templateDefaults?: Record<string, Record<string, any>>; workspaceTemplates?: WorkspaceTemplateChoice[];
      easyTemplates?: Array<{ id: string; name: string; type: string; defaultConfig?: Record<string, any> | null }>;
      templateUses?: Record<string, number>; editorMode?: "easy" | "full";
    };
  } = $props();

  const SOURCE_KINDS = [
    { key: "template", label: "Pakai template", icon: "templates", description: "Langsung isi gambar, judul, sumber" },
    { key: "url", label: "Link post / video", icon: "video", description: "X, YouTube, TikTok, Facebook" },
    { key: "upload", label: "Unggah", icon: "assets", description: "Video, gambar, atau dokumen" },
    { key: "text", label: "Teks sumber", icon: "captions", description: "Materi editorial tertulis" },
  ] as const;

  let workIdentity = $state<WorkIdentity>({ title: "", entityType: "anime", season: "" });
  let mode = $state<"easy" | "template" | "url" | "upload" | "text">(untrack(() => (data.editorMode === "easy" ? "easy" : "url")));
  // Easy mode offers the workspace's enabled single-image templates, under its names and in its order.
  const easyTemplates = $derived((data.workspaceTemplates || []).filter((row) => row.isActive)
    .map((row) => ({ row, template: EASY_IMAGE_TEMPLATES.find((item) => item.id === row.id) }))
    .filter((entry): entry is { row: WorkspaceTemplateChoice; template: (typeof EASY_IMAGE_TEMPLATES)[number] } => Boolean(entry.template))
    .map(({ row, template }) => ({ ...template, name: row.name || template.name })));
  let easyTemplateId = $state(untrack(() => easyTemplates[0]?.id || ""));
  $effect.pre(() => {
    if (!easyTemplates.some((template) => template.id === easyTemplateId)) easyTemplateId = easyTemplates[0]?.id || "";
  });
  /** Built-in defaults plus the admin-saved default, the same layering a new output gets. */
  const easyStyle = (id: string) => { const d = resolveTemplateConfig(id, data.templateDefaults?.[id]) as Record<string, any>; return { ...d, ...(d.editorialStyle || {}) }; };
  let sourceUrl = $state("");
  let sourceText = $state("");
  let context = $state("");
  let sourceFiles = $state<File[]>([]);
  let previewUrls = $state<string[]>([]);
  let imageMode = $state<"single" | "carousel">("single");
  const variantId = "classic";
  let imageTemplateId = $state("tmpl_mokultur_white_images");
  let isSubmitting = $state(false);
  let errorMessage = $state("");
  const newsNewTemplateId = "tmpl_mokultur_news_new_images";

  // "Buat juga": the outputs this source starts with. Untouched, it is exactly the single default output.
  const sourceKind = $derived((mode === "url" ? "video"
    : mode === "upload" && sourceFiles.length > 0 && sourceFiles.every((file) => file.type.startsWith("image/")) ? "image"
    : mode === "upload" && sourceFiles.some((file) => file.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name)) ? "video"
    : "none") as OutputSourceKind);
  const defaultPlan = $derived(defaultOutputPlan(sourceKind, imageMode, imageTemplateId, data.workspaceTemplates || []));
  let touchedPlan = $state<OutputRequest[]>([]);
  let planTouched = $state(false);
  let planKind = "";
  // A new mode or kind of source starts from its default plan again.
  $effect.pre(() => {
    const kind = `${mode}:${sourceKind}`;
    if (kind !== planKind) { planKind = kind; planTouched = false; }
  });
  const outputPlan = $derived(planTouched ? touchedPlan : defaultPlan);
  const showOutputPlan = $derived(mode === "url" || mode === "text" || (mode === "upload" && sourceFiles.length > 0));
  const singleTemplate = $derived(IMAGE_DESIGNS.find((template) => template.id === outputPlan.find((request) => request.format === "single")?.templateId));
  const planNotes = $derived(sourceKind === "image"
    ? (singleTemplate && sourceFiles.length > (singleTemplate.maxSingleSources || 1) ? { single: `Memakai ${singleTemplate.maxSingleSources || 1} gambar pertama.` } : {})
    : { carousel: "Gambar dipilih di editor setelah source siap.", single: "Gambar dipilih di editor setelah source siap." });
  function changeOutputPlan(next: OutputRequest[]) {
    touchedPlan = next;
    planTouched = true;
    // The first image output also drives the upload's image hints and legacy fields.
    const image = next.find((request) => request.format !== "video");
    if (sourceKind === "image" && image) { imageMode = image.format as typeof imageMode; imageTemplateId = image.templateId; }
  }

  // Shortcuts deep-link here: ?mode=url|upload|text&imageMode=single|carousel&template=<id>.
  let appliedSearch: string | null = null;
  untrack(() => applySearchParams($page.url.searchParams));
  $effect.pre(() => {
    const url = $page.url;
    if (url.search !== appliedSearch) untrack(() => applySearchParams(url.searchParams));
  });
  function applySearchParams(params: URLSearchParams) {
    appliedSearch = $page.url.search;
    const nextMode = params.get("mode");
    if (nextMode === "easy" || nextMode === "template" || nextMode === "url" || nextMode === "upload" || nextMode === "text") mode = nextMode;
    const easy = easyTemplates.find((item) => item.id === params.get("template"));
    if (mode === "template" && easy) easyTemplateId = easy.id;
    const nextImageMode = params.get("imageMode");
    if (nextImageMode === "single" || nextImageMode === "carousel") imageMode = nextImageMode;
    const template = IMAGE_DESIGNS.find((item) => item.id === params.get("template") && item.allowedModes.includes(imageMode));
    if (template) imageTemplateId = template.id;
    else if (imageMode === "carousel" && imageTemplateId === newsNewTemplateId) imageTemplateId = "tmpl_mokultur_white_images";
  }

  async function startFromTemplate() {
    if (!easyTemplateId) { errorMessage = "Pilih template terlebih dahulu."; return; }
    isSubmitting = true;
    try {
      const response = await fetch("/api/content", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sourceType: "template", imageTemplateId: easyTemplateId }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.message || "Gagal membuat konten dari template.");
      await goto(`/content/${body.content.id}`);
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : "Gagal membuat konten dari template.";
      isSubmitting = false;
    }
  }

  function selectMode(nextMode: typeof mode) {
    mode = nextMode;
    errorMessage = "";
  }

  function handleFileChange(event: Event) {
    previewUrls.forEach((url) => URL.revokeObjectURL(url));
    sourceFiles = Array.from((event.currentTarget as HTMLInputElement).files || []);
    previewUrls = sourceFiles.filter((file) => file.type.startsWith("image/")).map((file) => URL.createObjectURL(file));
    if (sourceFiles.length > 3 || (sourceFiles.length > 1 && imageTemplateId !== newsNewTemplateId)) imageMode = "carousel";
    if (imageMode === "carousel" && imageTemplateId === newsNewTemplateId) imageTemplateId = "tmpl_mokultur_white_images";
  }

  onMount(() => () => previewUrls.forEach((url) => URL.revokeObjectURL(url)));

  async function handleSubmit() {
    errorMessage = "";
    if (mode === "template") return startFromTemplate();
    if (mode === "url" && !sourceUrl.trim()) {
      errorMessage = "Masukkan link post atau video yang ingin diproses.";
      return;
    }
    if (mode === "text" && !sourceText.trim()) {
      errorMessage = "Masukkan source text yang akan dijadikan content.";
      return;
    }
    if (mode === "upload" && sourceFiles.length === 0) {
      errorMessage = "Pilih file source terlebih dahulu.";
      return;
    }
    if (mode === "upload" && !context.trim() && !sourceText.trim()) {
      errorMessage = "Konteks & sudut pandang wajib diisi untuk upload agar AI memahami isi media.";
      return;
    }
    // Only send a plan the user changed, so the default path stays exactly as before.
    const orderedPlan = orderOutputRequests(outputPlan);
    const requestedOutputs = orderedPlan.length > 0 && (planTouched || !sameOutputRequests(orderedPlan, defaultPlan)) ? orderedPlan : undefined;
    // A requested single image uses the first images it can hold; only the default path rejects extras.
    if (!requestedOutputs && mode === "upload" && imageMode === "single" && imageTemplateId === newsNewTemplateId && sourceFiles.length > 3) {
      errorMessage = "Template News New menerima maksimal 3 gambar untuk satu output.";
      return;
    }

    isSubmitting = true;
    try {
      let body: BodyInit;
      let headers: HeadersInit | undefined;
      if (mode === "upload") {
        const form = new FormData();
        sourceFiles.forEach((file) => form.append("sourceFiles", file));
        form.set("context", context);
        form.set("workIdentity", JSON.stringify(workIdentity));
        if (sourceText.trim()) form.set("sourceText", sourceText);
        if (sourceFiles.every((file) => file.type.startsWith("image/"))) {
          form.set("imageMode", imageMode);
          form.set("variantId", variantId);
          form.set("imageTemplateId", imageTemplateId);
        }
        if (requestedOutputs) form.set("outputs", JSON.stringify(requestedOutputs));
        body = form;
      } else {
        headers = { "Content-Type": "application/json" };
        body = JSON.stringify({
          sourceType: mode,
          workIdentity,
          sourceUrl: mode === "url" ? sourceUrl.trim() : undefined,
          sourceText: mode === "text" ? sourceText.trim() : undefined,
          context: context.trim() || undefined,
          outputs: requestedOutputs,
        });
      }

      const response = await fetch("/api/content", { method: "POST", headers, body });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || "Content gagal dibuat.");
      const query = new URLSearchParams(result.created ? {} : { existing: "1" });
      if (result.outputs?.[0]?.id) query.set("output", result.outputs[0].id);
      await goto(`/content/${result.content.id}${query.size ? `?${query}` : ""}`);
    } catch (error: any) {
      errorMessage = error?.message || "Content gagal dibuat. Coba lagi.";
    } finally {
      isSubmitting = false;
    }
  }
</script>

<svelte:head><title>Buat konten · Mokusocial</title></svelte:head>

<div data-slot="page" class="grid gap-6">
{#if mode === "easy"}
  <div class="grid w-full max-w-5xl gap-6">
    <PageHeader title="Buat konten" description="Tempel link atau unggah file, pilih format, lalu mulai. Caption dan desain disiapkan otomatis.">
      {#snippet actions()}
        <Button variant="outline" href="/content/new?mode=url" class="min-h-11"><Icon name="sliders" size={16} />Semua opsi</Button>
      {/snippet}
    </PageHeader>
    <EasyCreate workspaceTemplates={data.workspaceTemplates || []} templates={data.easyTemplates || []} templateUses={data.templateUses || {}} />
  </div>
{:else}
  <PageHeader title="Buat konten" description="Tambahkan satu sumber. Caption AI dibuat otomatis; jika sumbernya video, draft reels juga langsung disiapkan.">
    {#snippet actions()}
      <Button variant="outline" href="/content/new?mode=easy" class="min-h-11"><Icon name="zap" size={16} />Mode mudah</Button>
    {/snippet}
  </PageHeader>

  {#if errorMessage}
    <Alert.Root variant="destructive" aria-live="polite"><Icon name="alert-triangle" /><Alert.Description>{errorMessage}</Alert.Description></Alert.Root>
  {/if}

  <Card.Root>
    <Card.Content class="grid min-w-0 gap-6 min-[1100px]:grid-cols-[minmax(0,1.6fr)_minmax(20rem,1fr)] min-[1100px]:gap-8">
      <fieldset class="grid min-w-0 gap-2 min-[1100px]:col-span-full">
        <legend class="mb-2 text-sm font-medium">Pilih sumber konten</legend>
        <div class="grid grid-cols-2 gap-2 xl:grid-cols-4">
          {#each SOURCE_KINDS as option (option.key)}
            {@const active = mode === option.key}
            <Button variant={active ? "secondary" : "outline"} aria-pressed={active} onclick={() => selectMode(option.key)}
              class={cn("h-full min-h-16 flex-col items-start justify-start gap-1 px-3 py-2.5 text-left whitespace-normal", active && "ring-foreground ring-1")}>
              <span class="flex items-center gap-2 font-semibold"><Icon name={option.icon} size={16} />{option.label}</span>
              <span class="text-foreground/70 block text-xs font-normal">{option.description}</span>
            </Button>
          {/each}
        </div>
      </fieldset>

      <div class="grid min-w-0 content-start gap-6">
        {#if mode === "template"}
          <fieldset class="grid min-w-0 gap-1">
            <legend class="mb-1 text-sm font-medium">Pilih template</legend>
            <p class="text-muted-foreground mb-3 text-xs">Tanpa link atau konteks. Template terbuka dengan placeholder, lalu isi gambar, kategori, judul, sumber, dan byline.</p>
            {#if !easyTemplates.length}<p class="text-muted-foreground mb-3 text-xs" role="note">Belum ada template gambar tunggal yang aktif di workspace ini. Admin workspace bisa menambahkannya dari bank di halaman Template.</p>{/if}
            <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {#each easyTemplates as template (template.id)}
                {@const selected = easyTemplateId === template.id}
                <button type="button" aria-pressed={selected} onclick={() => (easyTemplateId = template.id)} ondblclick={startFromTemplate}
                  class={cn("bg-card hover:border-foreground/30 grid min-w-0 content-start gap-2 rounded-lg border p-2 text-left", selected && "border-foreground ring-foreground ring-1")}>
                  <span class="pointer-events-none block overflow-hidden rounded-md" aria-hidden="true">
                    <ScaledPreview baseWidth={240} ratio="4 / 5"><EditorialPreview input={{ design: template.design, headline: "Judul berita di sini", category: "KULTUR", source: "© Pemilik karya", style: easyStyle(template.id) }} /></ScaledPreview>
                  </span>
                  <strong class="block truncate text-xs font-semibold">{template.name}</strong>
                </button>
              {/each}
            </div>
          </fieldset>
        {:else if mode === "url"}
          <div class="grid gap-2">
            <Label for="sourceUrl">Link post atau video</Label>
            <Input id="sourceUrl" type="url" bind:value={sourceUrl} placeholder="https://www.youtube.com/watch?v=..." />
            <p class="text-muted-foreground text-xs">Gunakan link publik ke satu post atau video. Playlist, live stream, dan konten privat belum didukung.</p>
          </div>
        {:else if mode === "upload"}
          <div class="grid min-w-0 gap-2">
            <Label for="sourceFile">File sumber</Label>
            <Input id="sourceFile" type="file" multiple accept="video/*,image/*,.pdf" onchange={handleFileChange} class="h-auto min-h-9 py-1.5" />
            <p class="text-muted-foreground text-xs">Pilih satu gambar untuk Gambar Tunggal atau beberapa gambar untuk Carousel. File yang sama akan membuka konten yang sudah ada.</p>
            {#if sourceFiles.length > 0 && sourceFiles.every((file) => file.type.startsWith("image/"))}
              <div class="mt-2 grid gap-4 rounded-lg border p-3">
                <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {#each previewUrls as url, index (url)}
                    <figure class="bg-card min-w-0 overflow-hidden rounded-lg border">
                      <img src={url} alt={`Preview gambar ${index + 1}`} class="aspect-square w-full object-cover" />
                      <figcaption class="text-muted-foreground truncate p-2 text-xs">{index + 1}. {sourceFiles[index]?.name}</figcaption>
                    </figure>
                  {/each}
                </div>
                {#if outputPlan.some((request) => request.format === "carousel")}
                  <p class="text-muted-foreground text-xs">Carousel dapat berisi satu atau lebih slide. Setiap gambar menjadi satu slide.</p>
                {/if}
                {#if outputPlan.some((request) => request.templateId === newsNewTemplateId)}
                  <p class="text-muted-foreground text-xs">Satu hingga tiga gambar akan disusun menjadi satu desain. Urutan panel dan crop dapat diatur setelah draft dibuat.</p>
                {/if}
              </div>
            {/if}
          </div>
        {:else}
          <div class="grid gap-2">
            <Label for="sourceText">Teks sumber</Label>
            <Textarea id="sourceText" bind:value={sourceText} rows={6} placeholder="Tempel materi, kutipan, atau catatan sumber…" class="min-h-36" />
          </div>
        {/if}

        {#if showOutputPlan}
          <OutputFormatPicker value={outputPlan} minSelected={defaultPlan.length > 0 ? 1 : 0} workspaceTemplates={data.workspaceTemplates || []} disabled={isSubmitting} notes={planNotes} on:change={(event) => changeOutputPlan(event.detail)} />
        {/if}

        {#if mode !== "template"}
          <div class="grid gap-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <Label for="context">Konteks &amp; sudut pandang</Label>
              <span class="text-muted-foreground text-xs">{mode === "upload" ? "Wajib untuk upload" : "Opsional"}</span>
            </div>
            <Textarea id="context" bind:value={context} rows={4} placeholder="Sudut pandang, fokus cerita, dan konteks yang harus dipahami AI…" class="min-h-24" />
            <p class="text-muted-foreground text-xs">AI Caption dimulai segera setelah source tersimpan. Video akan menyiapkan draft Studio &amp; Reels tanpa auto-render.</p>
          </div>
        {/if}
      </div>

      {#if mode !== "template"}<aside class="min-w-0 min-[1100px]:border-l min-[1100px]:pl-8"><WorkIdentityFields bind:value={workIdentity} disabled={isSubmitting} /></aside>{/if}

      <div class="flex flex-col-reverse gap-2 border-t pt-4 min-[1100px]:col-span-full sm:flex-row sm:items-center sm:justify-between">
        <Button variant="ghost" href="/content" class="text-muted-foreground">Batal</Button>
        <Button onclick={handleSubmit} disabled={isSubmitting} aria-busy={isSubmitting}>
          {#if isSubmitting}
            <Spinner aria-hidden="true" />{mode === "template" ? "Menyiapkan template…" : "Menyimpan source…"}
          {:else}
            <Icon name="sparkles" size={16} />{mode === "template" ? "Mulai dengan template ini" : "Buat konten"}
          {/if}
        </Button>
      </div>
    </Card.Content>
  </Card.Root>
{/if}
</div>
